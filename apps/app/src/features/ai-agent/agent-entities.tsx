import {
  useAgentProposalData,
  usePhoto,
  useRatingAverages,
  useRecipeImage,
} from '@housekeeping/api';
import {
  formatAverage,
  type Activity,
  type AgentExtra,
  type Recipe,
  type Restaurant,
} from '@housekeeping/core';
import { Button, MediaCard, ScrollRow, Text, useBreakpoint, useTheme } from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { useCoverSources } from '@/features/recipes/recipe-cover';
import { RecipeDescription } from '@/features/recipes/recipe-meta';

import { useAgentOpen } from './agent-open';

// Preview feedback 28.11.: the household's own entries the agent shows (show_entities) — cards
// from the app's own data (photo, title, a line of what matters), one card alone, several as a
// row like the place cards. A tap opens the entry in the app. An entry gone meanwhile is left out.

const CARD_WIDTH = 220;
/** Spec 0069, AC-012: the first cards of a long row, then "Mehr zeigen" adds as many again. */
const ROW = 12;
const COURSE: Record<string, string> = {
  breakfast: 'Frühstück',
  main: 'Hauptgericht',
  side: 'Beilage',
  dessert: 'Dessert',
  snack: 'Snack',
  drink: 'Getränk',
};

function RecipeCard(props: { recipe: Recipe; testID: string }) {
  const { recipe } = props;
  const image = useRecipeImage(recipe, 'thumb');
  // Spec 0067, step C (B's open point): a collection without its own photo shows the collage of
  // its recipes' photos, as everywhere else (spec 0009, E14).
  const covers = useCoverSources(recipe, 'thumb');
  const open = useAgentOpen();
  const collection = recipe.kind === 'collection';
  // A collection says so in its badge; its line stays empty.
  const meta = collection
    ? ''
    : [
        recipe.course ? COURSE[recipe.course] : '',
        recipe.totalMinutes ? `${recipe.totalMinutes} Min.` : '',
      ]
        .filter(Boolean)
        .join(' · ');
  return (
    <MediaCard
      title={recipe.title}
      meta={
        recipe.description?.trim() ? (
          <View style={{ gap: 2 }}>
            <RecipeDescription recipe={recipe} />
            {meta ? (
              <Text variant="caption" color="muted">
                {meta}
              </Text>
            ) : null}
          </View>
        ) : (
          meta || undefined
        )
      }
      image={image}
      {...(collection && covers.length > 1 ? { images: covers } : {})}
      placeholderIcon={collection ? 'folder-open' : 'utensils'}
      layout="photoTop"
      photoAspectRatio={4 / 3}
      badge={{
        label: collection ? 'Sammlung' : 'Rezept',
        icon: collection ? 'folder-open' : 'chef-hat',
      }}
      onPress={() =>
        open({ kind: recipe.kind === 'collection' ? 'collection' : 'recipe', id: recipe.id })
      }
      testID={props.testID}
    />
  );
}

function PlaceEntityCard(props: {
  place: Restaurant | Activity;
  kind: 'restaurant' | 'activity';
  testID: string;
}) {
  const { place, kind } = props;
  const photo = usePhoto(place.photoPath, 'thumb');
  const open = useAgentOpen();
  // Spec 0079: the average of the lists, visits included.
  const average = useRatingAverages().get(place.id);
  const meta = [
    average === undefined ? '' : `★ ${formatAverage(average)}`,
    kind === 'restaurant' ? ((place as Restaurant).cuisine ?? '') : '',
    kind === 'activity' && (place as Activity).remembered ? 'Gemerkt' : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <MediaCard
      title={place.name}
      meta={meta || undefined}
      image={photo.uri ? { uri: photo.uri } : undefined}
      placeholderIcon={kind === 'restaurant' ? 'utensils' : 'mountain'}
      layout="photoTop"
      photoAspectRatio={4 / 3}
      badge={{ label: kind === 'restaurant' ? 'Restaurant' : 'Aktivität' }}
      onPress={() => open({ kind, id: place.id })}
      testID={props.testID}
    />
  );
}

export function AgentEntities(props: {
  extra: Extract<AgentExtra, { kind: 'entities' }>;
  testID: string;
}) {
  const data = useAgentProposalData();
  const theme = useTheme();
  const { isPhone } = useBreakpoint();
  const [room, setRoom] = useState(ROW);
  if (!data) return null;
  const cards = props.extra.items.flatMap((item, index) => {
    const testID = `${props.testID}-${index}`;
    if (item.kind === 'recipe' || item.kind === 'collection') {
      const recipe = data.recipes.find((row) => row.id === item.id);
      return recipe ? [<RecipeCard key={item.id} recipe={recipe} testID={testID} />] : [];
    }
    const rows: readonly (Restaurant | Activity)[] =
      item.kind === 'restaurant' ? data.restaurants : data.activities;
    const place = rows.find((row) => row.id === item.id);
    return place
      ? [<PlaceEntityCard key={item.id} place={place} kind={item.kind} testID={testID} />]
      : [];
  });
  if (cards.length === 0) return null;
  return (
    <View style={{ gap: 8 }} testID={props.testID}>
      {props.extra.title ? <Text variant="smallStrong">{props.extra.title}</Text> : null}
      <View style={isPhone ? { marginRight: -theme.shape.gutter } : null}>
        <ScrollRow
          gap={10}
          contentStyle={{ alignItems: 'stretch', paddingRight: isPhone ? theme.shape.gutter : 0 }}
          testID={`${props.testID}-row`}
        >
          {cards.slice(0, room).map((card) => (
            <View key={card.key} style={{ width: CARD_WIDTH }}>
              {card}
            </View>
          ))}
          {cards.length > room ? (
            <View style={{ justifyContent: 'center' }}>
              <Button
                label={`Mehr zeigen (${cards.length - room})`}
                variant="secondary"
                size="sm"
                onPress={() => setRoom(room + 2 * ROW)}
                testID={`${props.testID}-more`}
              />
            </View>
          ) : null}
        </ScrollRow>
      </View>
    </View>
  );
}
