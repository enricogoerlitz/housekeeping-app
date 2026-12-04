import { useArticlesById, useRatingAverages } from '@housekeeping/api';
import type { Activity, Recipe, Restaurant } from '@housekeeping/core';
import { Photo, PhotoCollage, Row, Text, useTheme } from '@housekeeping/ui';
import { View } from 'react-native';

import { ActivityToggles, useActivityLine } from '@/features/activities/activity-entry';
import { ActivityPhoto } from '@/features/activities/activity-photo';
import { COLLECTION_BADGE, RecipeToggles, useCardMedia } from '@/features/recipes/recipe-grid';
import { RecipeCardMeta } from '@/features/recipes/recipe-meta';
import { restaurantMeta } from '@/features/restaurants/labels';
import { RestaurantToggles } from '@/features/restaurants/restaurant-entry';
import { RESTAURANT_ICON } from '@/features/restaurants/restaurant-form';
import { AverageRating } from '@/features/shell/household-rating';
import { FLAT_ROW_PADDING, ListEntry } from '@/features/shell/list-view';
import { OwnPhoto } from '@/features/shell/own-photo';

import { EntryMenu, entryName, type HouseholdEntry } from './agent-entry-menu';
import { IMAGE_GENERATING, MakeImageButton } from '@/features/recipes/make-image-button';
import { useRecipeImageMaker } from '@/features/recipes/use-recipe-image';

// Spec 0069, REQ-024: one household entry as a row of the calm list in the chat — small photo, name
// and one line, then the toggles of the app's lists and ⋯, in the same columns for every kind.

/** Side of a row's photo. */
export const ROW_PHOTO = 48;

const PAGE: Record<HouseholdEntry['kind'], string> = {
  recipe: 'rezept',
  restaurant: 'restaurant',
  activity: 'aktivitaet',
};

function RecipeContent(props: { recipe: Recipe; titleLines: number; generating: boolean }) {
  const theme = useTheme();
  const articlesById = useArticlesById();
  const { recipe } = props;
  const { contents, ...media } = useCardMedia(recipe);
  const frame = { width: ROW_PHOTO, height: ROW_PHOTO, radius: theme.shape.radius.photo };
  return (
    <>
      {media.images ? (
        <PhotoCollage {...frame} sources={media.images} />
      ) : (
        <Photo
          {...frame}
          source={media.image}
          placeholderIcon={media.placeholderIcon}
          generating={props.generating ? IMAGE_GENERATING : undefined}
        />
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text variant="rowTitle" numberOfLines={props.titleLines}>
          {recipe.title}
        </Text>
        <RecipeCardMeta recipe={recipe} articlesById={articlesById} contents={contents} />
      </View>
    </>
  );
}

function PlaceText(props: { place: Restaurant | Activity; line: string; titleLines: number }) {
  const average = useRatingAverages().get(props.place.id);
  return (
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
      <Text variant="rowTitle" numberOfLines={props.titleLines}>
        {props.place.name}
      </Text>
      <Row gap={8}>
        <AverageRating average={average} />
        {props.line ? (
          <Text variant="caption" color="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
            {props.line}
          </Text>
        ) : null}
      </Row>
    </View>
  );
}

function RestaurantContent(props: { restaurant: Restaurant; titleLines: number }) {
  const { restaurant } = props;
  return (
    <>
      <OwnPhoto
        photoPath={restaurant.photoPath}
        name={restaurant.name}
        placeholderIcon={RESTAURANT_ICON}
        size="thumb"
        width={ROW_PHOTO}
        height={ROW_PHOTO}
      />
      <PlaceText
        place={restaurant}
        line={restaurantMeta(restaurant)}
        titleLines={props.titleLines}
      />
    </>
  );
}

function ActivityContent(props: { activity: Activity; titleLines: number }) {
  const { activity } = props;
  const line = useActivityLine(activity);
  return (
    <>
      <ActivityPhoto activity={activity} size="thumb" width={ROW_PHOTO} height={ROW_PHOTO} />
      <PlaceText place={activity} line={line} titleLines={props.titleLines} />
    </>
  );
}

/** The toggles of the entry's own list: heart, bookmark and, in its mode, "Auswahl". */
export function EntryToggles(props: {
  item: HouseholdEntry;
  isFavorite: boolean;
  overlay?: boolean;
  /** A row has the bookmark in its ⋯ (`EntryMenu`), so the hearts stand in one column. */
  inRow?: boolean;
}) {
  const { item, isFavorite, overlay } = props;
  if (item.kind === 'recipe') return <RecipeToggles recipe={item.entry} overlay={overlay} />;
  if (item.kind === 'restaurant')
    return (
      <RestaurantToggles
        restaurantId={item.entry.id}
        name={item.entry.name}
        isFavorite={isFavorite}
        overlay={overlay}
      />
    );
  return (
    <ActivityToggles
      activity={item.entry}
      isFavorite={isFavorite}
      overlay={overlay}
      withoutRemember={props.inRow}
    />
  );
}

export function AgentEntryRow(props: {
  item: HouseholdEntry;
  isFavorite: boolean;
  selected: boolean;
  narrow: boolean;
  onOpen: () => void;
  testID: string;
}) {
  const { item, narrow, testID } = props;
  const theme = useTheme();
  const name = entryName(item);
  const titleLines = narrow ? 2 : 1;
  const collection = item.kind === 'recipe' && item.entry.kind === 'collection';
  // Spec 0075, REQ-031: a recipe without a photo makes its AI image with one tap.
  const image = useRecipeImageMaker(item.kind === 'recipe' ? item.entry : undefined);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingRight: 4,
        backgroundColor: props.selected ? theme.colors.accentSoft : undefined,
      }}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <ListEntry
          label={collection ? `${name}, ${COLLECTION_BADGE.label}` : name}
          href={`/${PAGE[item.kind]}/${item.entry.id}`}
          selected={props.selected}
          onPress={props.onOpen}
          flat
          testID={testID}
        >
          {item.kind === 'recipe' ? (
            <RecipeContent
              recipe={item.entry}
              titleLines={titleLines}
              generating={!!image?.making}
            />
          ) : item.kind === 'restaurant' ? (
            <RestaurantContent restaurant={item.entry} titleLines={titleLines} />
          ) : (
            <ActivityContent activity={item.entry} titleLines={titleLines} />
          )}
        </ListEntry>
      </View>
      <EntryToggles item={item} isFavorite={props.isFavorite} inRow />
      <EntryMenu item={item} inRow testID={`${testID}-more`} />
      {image && !image.making ? (
        // Over the photo's corner, but beside the row's link: a button in a link is invalid.
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            left: FLAT_ROW_PADDING,
            top: 0,
            bottom: 0,
            width: ROW_PHOTO,
            justifyContent: 'center',
          }}
        >
          <View pointerEvents="box-none" style={{ height: ROW_PHOTO }}>
            {/* Over the corner, so the small placeholder keeps its symbol. */}
            <View style={{ position: 'absolute', right: -5, bottom: -5 }}>
              <MakeImageButton size={22} onPress={image.make} testID={`${testID}-make-image`} />
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}
