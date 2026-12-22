import {
  useAgentProposalData,
  useArticlesById,
  useCurrentMember,
  useRatingAverages,
} from '@housekeeping/api';
import { recipeInVariant, type AgentEntityRef, type AgentExtra } from '@housekeeping/core';
import { View } from 'react-native';

import { ActivityTile } from '@/features/activities/activity-entry';
import { RecipeTile } from '@/features/recipes/recipe-grid';
import { RestaurantTile } from '@/features/restaurants/restaurant-entry';

import { EntryMenu, type HouseholdEntry } from './agent-entry-menu';
import { AgentEntryRow } from './agent-entry-row';
import { useAgentOpen, useOpenedBeside } from './agent-open-context';
import { AgentResults, type AgentResult } from './agent-results';
import { IMAGE_GENERATING, MakeImageButton } from '@/features/recipes/make-image-button';
import { useRecipeImageMaker } from '@/features/recipes/use-recipe-image';

// Preview feedback 28.11.: the household's own entries the agent shows (show_entities), from the
// app's own data; an entry gone meanwhile is left out. Spec 0069, REQ-024: they are the tiles of the
// app's lists with everything those can do, or the rows of a calm list. A tap opens the entry beside
// the chat.

const CARD_WIDTH = 220;

function EntryTile(props: {
  item: HouseholdEntry;
  isFavorite: boolean;
  selected: boolean;
  onOpen: () => void;
  testID: string;
}) {
  const { item } = props;
  const articlesById = useArticlesById();
  const average = useRatingAverages().get(item.entry.id);
  // Spec 0075, REQ-031: a recipe without a photo makes its AI image with one tap.
  const image = useRecipeImageMaker(item.kind === 'recipe' ? item.entry : undefined);
  const shared = {
    selected: props.selected,
    action: <EntryMenu item={item} testID={`${props.testID}-more`} />,
  };
  const place = { ...shared, average, isFavorite: props.isFavorite, onPress: props.onOpen };
  return (
    <View style={{ flex: 1 }} testID={props.testID}>
      {item.kind === 'recipe' ? (
        <RecipeTile
          {...shared}
          recipe={item.entry}
          articlesById={articlesById}
          onOpen={props.onOpen}
          generating={image?.making ? IMAGE_GENERATING : undefined}
          photoAction={
            image && !image.making ? (
              <MakeImageButton onPress={image.make} testID={`${props.testID}-make-image`} />
            ) : undefined
          }
        />
      ) : item.kind === 'restaurant' ? (
        <RestaurantTile {...place} restaurant={item.entry} />
      ) : (
        <ActivityTile {...place} activity={item.entry} />
      )}
    </View>
  );
}

export function AgentEntities(props: {
  extra: Extract<AgentExtra, { kind: 'entities' }>;
  testID: string;
}) {
  const data = useAgentProposalData();
  const me = useCurrentMember();
  const open = useAgentOpen();
  const beside = useOpenedBeside();
  if (!data) return null;
  const entryOf = (ref: AgentEntityRef): HouseholdEntry | undefined => {
    if (ref.kind === 'restaurant') {
      const entry = data.restaurants.find((row) => row.id === ref.id);
      return entry && { kind: 'restaurant', entry };
    }
    if (ref.kind === 'activity') {
      const entry = data.activities.find((row) => row.id === ref.id);
      return entry && { kind: 'activity', entry };
    }
    const entry = data.recipes.find((row) => row.id === ref.id);
    // Spec 0210, AC-007 (K13-06): „Mango-Curry · mit Hähnchen“ with that variant's diet.
    return entry && { kind: 'recipe', entry: recipeInVariant(entry, ref.variant) };
  };
  const items = props.extra.items.flatMap((ref, index): AgentResult[] => {
    const item = entryOf(ref);
    if (!item) return [];
    const shared = {
      item,
      isFavorite: item.entry.favoriteOf.includes(me.id),
      selected: beside?.id === ref.id,
      onOpen: () => open({ kind: ref.kind, id: ref.id }),
      testID: `${props.testID}-${index}`,
    };
    return [
      {
        key: ref.id,
        card: () => <EntryTile {...shared} />,
        row: (narrow) => <AgentEntryRow {...shared} narrow={narrow} />,
      },
    ];
  });
  if (items.length === 0) return null;
  return (
    <AgentResults
      title={props.extra.title ?? (items.length > 1 ? `${items.length} Einträge` : undefined)}
      items={items}
      cardWidth={CARD_WIDTH}
      testID={props.testID}
    />
  );
}
