import {
  toggleFavorite,
  useArticlesById,
  useCollectionContents,
  useCurrentMember,
  useRecipeImage,
} from '@housekeeping/api';
import type { Article, Id, Recipe } from '@housekeeping/core';
import {
  KIND_ICONS,
  MediaCard,
  Photo,
  PhotoCollage,
  Row,
  Text,
  useBreakpoint,
  useTheme,
} from '@housekeeping/ui';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { FavoriteToggle } from '@/features/shell/corner-toggle';
import {
  ListEntry,
  OpenBesideButton,
  useRowPhoto,
  useRowTitleLines,
  type BesideProps,
} from '@/features/shell/list-view';
import { SelectionToggle } from '@/features/shell/selection-toggle';

import { useCoverSources } from './recipe-cover';
import { dietHint, RecipeCardMeta, RecipeDescription } from './recipe-meta';

/** The Kennzeichen of a collection on its tile, over the photo's bottom left (spec 0009, AC-018). */
export const COLLECTION_BADGE = { label: 'Sammlung', icon: KIND_ICONS.collection };

/**
 * What a card shows of a recipe or a collection: a collection gets its cover (own photo, collage
 * or stack placeholder, E14), the Kennzeichen "Sammlung" and its contents for the meta line.
 */
export function useCardMedia(recipe: Recipe) {
  const collection = recipe.kind === 'collection';
  const contents = useCollectionContents(collection ? recipe.id : undefined);
  // Cards and rows show the preview (spec 0071, REQ-001).
  const image = useRecipeImage(recipe, 'thumb');
  const images = useCoverSources(recipe, 'thumb');
  return collection
    ? {
        images,
        contents,
        badge: { ...COLLECTION_BADGE, testID: `recipe-card-badge-${recipe.id}` },
      }
    : { image, contents, placeholderIcon: KIND_ICONS.recipe };
}

const GAP = 12;

export interface RecipeGridProps {
  recipes: Recipe[];
  onOpen: (recipeId: Id) => void;
  /** Forces one card per row with a thumbnail, e.g. in a narrow column. */
  compact?: boolean;
  /** Replaces the default meta line, e.g. with the reason of an AI search hit. */
  meta?: (recipe: Recipe) => ReactNode;
  /** testID per card; default `recipe-card-${id}`. */
  cardTestID?: (recipe: Recipe) => string;
}

/** Recipe cards in as many columns as the measured width allows (the AI search hits). */
export function RecipeGrid(props: RecipeGridProps) {
  const theme = useTheme();
  const articlesById = useArticlesById();
  const [width, setWidth] = useState(0);
  const thumb = props.compact || theme.shape.media === 'thumbRow';
  const minCard = thumb ? 300 : 168;
  const columns = width > 0 ? Math.max(1, Math.floor((width + GAP) / (minCard + GAP))) : 1;
  const cardWidth = columns > 1 ? (width - GAP * (columns - 1)) / columns : undefined;
  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}
    >
      {props.recipes.map((recipe) => (
        <View
          key={recipe.id}
          style={cardWidth !== undefined ? { width: cardWidth } : { width: '100%' }}
        >
          <RecipeCard
            recipe={recipe}
            articlesById={articlesById}
            compact={props.compact}
            meta={props.meta}
            testID={props.cardTestID ? props.cardTestID(recipe) : `recipe-card-${recipe.id}`}
            onOpen={props.onOpen}
          />
        </View>
      ))}
    </View>
  );
}

/**
 * One tile of the recipe grid on "Essen" (spec 0008, AC-014): photo on top in 4:3 in every theme,
 * so two tiles fit side by side on phones; the title grows on wider screens. The meta line shows
 * the course (spec 0038, AC-007), minutes, the diet and the average rating ("★ 4,8", AC-040).
 */
export function RecipeTile(
  props: BesideProps & {
    recipe: Recipe;
    articlesById: Record<Id, Article>;
    onOpen: (recipeId: Id) => void;
    /** A button on the photo, e.g. the agent's "Bild mit KI erzeugen" (spec 0075, REQ-031). */
    photoAction?: ReactNode;
    /** The photo is being generated; read with this label. */
    generating?: string;
  },
) {
  const { recipe } = props;
  const { isPhone } = useBreakpoint();
  const { contents, ...media } = useCardMedia(recipe);
  // Spec 0070, AC-047: "vegetarisch"/"vegan" over the photo's bottom left corner of a recipe.
  const hint = recipe.kind === 'recipe' ? dietHint(recipe, props.articlesById) : undefined;
  return (
    <MediaCard
      testID={`recipe-card-${recipe.id}`}
      title={recipe.title}
      {...media}
      {...(hint
        ? {
            badge: {
              label: hint,
              icon: 'leaf' as const,
              tone: 'success' as const,
              testID: `recipe-card-diet-${recipe.id}`,
            },
          }
        : {})}
      layout="photoTop"
      photoAspectRatio={4 / 3}
      size={isPhone || props.selected !== undefined ? 'm' : 'l'}
      corner={<RecipeToggles recipe={recipe} overlay />}
      photoAction={props.photoAction}
      generating={props.generating}
      action={
        props.action ??
        (props.onOpenBeside ? (
          <OpenBesideButton
            name={recipe.title}
            onPress={props.onOpenBeside}
            testID={`recipe-card-${recipe.id}-beside`}
          />
        ) : undefined)
      }
      selected={props.selected}
      meta={
        <View style={{ gap: 4 }}>
          <RecipeDescription recipe={recipe} lines={2} />
          <RecipeCardMeta
            recipe={recipe}
            articlesById={props.articlesById}
            contents={contents}
            course
          />
        </View>
      }
      onPress={() => props.onOpen(recipe.id)}
      href={`/rezept/${recipe.id}`}
    />
  );
}

/** One card; its own photo wins over the sample photo (spec 0004, AC-017), a collection as above. */
function RecipeCard(props: {
  recipe: Recipe;
  articlesById: Record<Id, Article>;
  compact?: boolean;
  meta?: (recipe: Recipe) => ReactNode;
  testID: string;
  onOpen: (recipeId: Id) => void;
}) {
  const { recipe } = props;
  const { contents, ...media } = useCardMedia(recipe);
  return (
    <MediaCard
      testID={props.testID}
      title={recipe.title}
      {...media}
      layout={props.compact ? 'thumbRow' : 'auto'}
      meta={
        props.meta ? (
          props.meta(recipe)
        ) : (
          <View style={{ gap: 4 }}>
            <RecipeDescription recipe={recipe} />
            <RecipeCardMeta recipe={recipe} articlesById={props.articlesById} contents={contents} />
          </View>
        )
      }
      onPress={() => props.onOpen(recipe.id)}
    />
  );
}

/** Side of the photo of a list entry below the desktop width (spec 0038, decision 2). */
const ROW_PHOTO = 56;

/**
 * One entry of the recipe list (spec 0038, REQ-001, decision 2): the photo small on the left,
 * the title and one line of details, like a restaurant in its list; `selected` marks the recipe
 * shown beside the list.
 */
export function RecipeRow(props: {
  recipe: Recipe;
  articlesById: Record<Id, Article>;
  selected: boolean;
  onOpen: (recipeId: Id) => void;
}) {
  const theme = useTheme();
  const { recipe } = props;
  const { contents, ...media } = useCardMedia(recipe);
  const side = useRowPhoto(ROW_PHOTO);
  const titleLines = useRowTitleLines();
  const frame = { width: side, height: side, radius: theme.shape.radius.photo };
  const label = 'badge' in media ? `${recipe.title}, ${COLLECTION_BADGE.label}` : recipe.title;
  return (
    <ListEntry
      testID={`recipe-card-${recipe.id}`}
      label={label}
      href={`/rezept/${recipe.id}`}
      selected={props.selected}
      onPress={() => props.onOpen(recipe.id)}
    >
      {media.images ? (
        <PhotoCollage {...frame} sources={media.images} />
      ) : (
        <Photo {...frame} source={media.image} placeholderIcon={media.placeholderIcon} />
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <Text variant="rowTitle" numberOfLines={titleLines}>
          {recipe.title}
        </Text>
        <RecipeDescription recipe={recipe} />
        <RecipeCardMeta recipe={recipe} articlesById={props.articlesById} contents={contents} />
      </View>
      <RecipeToggles recipe={recipe} />
    </ListEntry>
  );
}

/**
 * Heart (my favourite) and "Auswahl" at the top right of a recipe tile or row, as on restaurants
 * and activities (spec 0074, AC-008): a tap toggles without opening the recipe.
 */
export function RecipeToggles(props: { recipe: Recipe; overlay?: boolean }) {
  const me = useCurrentMember();
  const { recipe } = props;
  const favorite = recipe.favoriteOf.includes(me.id);
  return (
    <Row gap={0}>
      <FavoriteToggle
        active={favorite}
        overlay={props.overlay}
        onPress={() => toggleFavorite(recipe.id)}
        testID={`recipe-card-${recipe.id}-favorite`}
      />
      <SelectionToggle
        kind="recipe"
        itemId={recipe.id}
        name={recipe.title}
        overlay={props.overlay}
        testID={`recipe-card-${recipe.id}-selection`}
      />
    </Row>
  );
}
