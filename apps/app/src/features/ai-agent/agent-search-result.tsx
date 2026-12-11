import { agentSearchOf, type Id } from '@housekeeping/core';
import { Button, Sheet } from '@housekeeping/ui';
import { useEffect, useEffectEvent, useState } from 'react';
import { View } from 'react-native';

import { ActivityFormSheet } from '@/features/activities/activity-form';
import { useDraftInput } from '@/features/recipes/ai-fill';
import { useOpenRecipe } from '@/features/recipes/navigation';
import { useTakeWebRecipe } from '@/features/recipes/take-web-recipe';
import { AddRestaurantSheet } from '@/features/restaurants/add-restaurant-sheet';
import { useOnlineOnly } from '@/features/shell/offline';
import { useWebSearch } from '@/features/web-search/use-web-search';
import {
  webSearchPrimary,
  WebSearchPanel,
  WebSearchPreview,
  type WebTake,
} from '@/features/web-search/web-search-panel';

import { AgentEntities } from './agent-entities';
import { SearchBubble } from './agent-messages';
import { useAgentOpen } from './agent-open-context';
import type { ChatSearch, ChatSearches } from './use-chat-searches';

/**
 * Spec 0069, REQ-005: one search without the agent in the chat — what was searched and the hits as
 * in the app's search windows (AC-008). A hit opens in a window with "Übernehmen": a recipe in the
 * recipe editor, a place in its form, each with "Gibt es das schon?"; what was created stands below
 * the hits as its card.
 */
export function AgentSearchResult(props: {
  search: ChatSearch;
  onFound: ChatSearches['onFound'];
  onTaken: ChatSearches['onTaken'];
  testID: string;
}) {
  const { testID } = props;
  const { id, query, slug, taken } = props.search;
  const { kind, label } = agentSearchOf(slug);
  const online = useOnlineOnly();
  const search = useWebSearch(kind, query, null);
  const recipeRows = useDraftInput();
  const takeRecipe = useTakeWebRecipe();
  const openRecipe = useOpenRecipe();
  const openEntry = useAgentOpen();
  const [place, setPlace] = useState<WebTake | undefined>();

  const begin = useEffectEvent(() => search.search());
  useEffect(() => {
    const start = setTimeout(() => begin(), 0);
    return () => clearTimeout(start);
  }, []);
  const found = search.state.status === 'results' ? search.state.results : undefined;
  const { onFound } = props;
  useEffect(() => {
    if (found) onFound(id, found);
  }, [id, found, onFound]);

  const openExisting = (entryId: Id) => openEntry({ kind, id: entryId });
  const take = (chosen: WebTake) => {
    search.back();
    if (kind !== 'recipe') {
      setPlace(chosen);
      return;
    }
    takeRecipe(chosen, {
      onTaken: (recipeId) => {
        props.onTaken(id, { kind, id: recipeId });
        openRecipe(recipeId);
      },
      onOpenExisting: openExisting,
    });
  };
  const placeForm = {
    taken: place,
    onClose: () => setPlace(undefined),
    onOpenExisting: openExisting,
  };
  const created = (entryId: Id) => props.onTaken(id, { kind, id: entryId });

  return (
    <View style={{ gap: 12 }} testID={testID}>
      <SearchBubble command={`/${label}`} text={query} testID={`${testID}-query`} />
      <WebSearchPanel search={search} withField={false} withPreview={false} testID={testID} />
      {search.state.status === 'failed' ? (
        <View style={{ alignItems: 'flex-start' }}>
          <Button
            label="Nochmal suchen"
            variant="link"
            size="sm"
            disabled={online.disabled}
            hint={online.hint}
            onPress={() => search.search()}
            testID={`${testID}-again`}
          />
        </View>
      ) : null}
      {taken.length > 0 ? (
        // Only what the household has by now shows (a recipe once it was saved).
        <AgentEntities
          extra={{ kind: 'entities', id: `${id}-created`, items: [...taken] }}
          testID={`${testID}-created`}
        />
      ) : null}
      {search.preview ? (
        <Sheet
          visible
          size="l"
          title="Treffer ansehen"
          onClose={search.back}
          actions={{
            primary: webSearchPrimary(search, online, take, testID),
            cancel: { label: 'Abbrechen', onPress: search.back, testID: `${testID}-cancel` },
          }}
          testID={`${testID}-sheet`}
        >
          <WebSearchPreview search={search} rows={recipeRows} withBack={false} testID={testID} />
        </Sheet>
      ) : null}
      {place && kind === 'restaurant' ? (
        <AddRestaurantSheet {...placeForm} onCreated={created} />
      ) : null}
      {place && kind === 'activity' ? <ActivityFormSheet {...placeForm} onSaved={created} /> : null}
    </View>
  );
}
