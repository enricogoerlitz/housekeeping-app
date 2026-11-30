import {
  averageRating,
  collectionDiet,
  collectionRecipeCountLabel,
  deriveRecipeDiet,
  formatAverage,
  recipeFitsPreference,
  tileCourseLabel,
  type Article,
  type CollectionContent,
  type Id,
  type Recipe,
} from '@housekeeping/core';
import { Badge, Icon, Row, Text } from '@housekeeping/ui';

/**
 * Short diet hint for a recipe card: the default variant's diet when it is plant-based,
 * otherwise whether another variant would fit ("vegetarisch möglich"). Undefined when neither.
 */
function dietHint(recipe: Recipe, articlesById: Record<Id, Article>): string | undefined {
  if (recipe.ingredients.length === 0) return undefined;
  const diet = deriveRecipeDiet(recipe, undefined, articlesById);
  if (diet === 'vegan') return 'vegan';
  if (diet === 'vegetarian') {
    return recipeFitsPreference(recipe, 'vegan', articlesById)
      ? 'vegetarisch · vegan möglich'
      : 'vegetarisch';
  }
  if (recipeFitsPreference(recipe, 'vegan', articlesById)) return 'vegan möglich';
  if (recipeFitsPreference(recipe, 'vegetarian', articlesById)) return 'vegetarisch möglich';
  return undefined;
}

/**
 * A collection's diet hint (spec 0009, AC-020): only when everything in it is plant-based; there
 * is no variant to choose, so no "möglich".
 */
function collectionDietHint(
  collection: Recipe,
  contents: readonly CollectionContent[],
  articlesById: Record<Id, Article>,
): string | undefined {
  const diet = collectionDiet(collection, contents, articlesById);
  if (diet === 'vegan') return 'vegan';
  if (diet === 'vegetarian') return 'vegetarisch';
  return undefined;
}

/**
 * The line under a recipe title: minutes, diet hint, average rating ("★ 4,8", AC-040). A
 * collection shows the number of its recipes instead of minutes ("2 Rezepte", none at 0;
 * spec 0009, AC-018, AC-024). With `course` the tile leads with the course as a neutral badge
 * (spec 0038, AC-007); the list entry and the AI hits leave it out.
 */
/**
 * The recipe's description under its title (spec 0070, REQ-006, AC-009): one line ending in "…"
 * in lists and rows, up to two lines on tiles; nothing without a description.
 */
export function RecipeDescription(props: { recipe: Recipe; lines?: 1 | 2 }) {
  const description = props.recipe.description?.trim();
  if (!description) return null;
  return (
    <Text
      variant="small"
      color="muted"
      numberOfLines={props.lines ?? 1}
      testID={`recipe-description-${props.recipe.id}`}
    >
      {description}
    </Text>
  );
}

export function RecipeCardMeta(props: {
  recipe: Recipe;
  articlesById: Record<Id, Article>;
  /** What a collection contains; only read for a collection. */
  contents?: readonly CollectionContent[];
  /** Shows the course first ("Hauptgericht"); only the tile view sets it. */
  course?: boolean;
}) {
  const { recipe } = props;
  const collection = recipe.kind === 'collection';
  const contents = props.contents ?? [];
  const hint = collection
    ? collectionDietHint(recipe, contents, props.articlesById)
    : dietHint(recipe, props.articlesById);
  const count = collection ? collectionRecipeCountLabel(contents.length) : '';
  const rating = averageRating(recipe);
  const course = props.course ? tileCourseLabel(recipe) : undefined;
  const facts = [
    recipe.cuisine?.trim(),
    recipe.totalMinutes !== undefined ? `${recipe.totalMinutes} Min` : undefined,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Row gap={8} wrap>
      {course ? <Badge label={course} testID={`recipe-card-course-${recipe.id}`} /> : null}
      {count ? (
        <Text variant="caption" color="muted" testID={`recipe-card-count-${recipe.id}`}>
          {count}
        </Text>
      ) : null}
      {facts ? (
        // Küche and time share one quiet line, no extra badge (Enrico, 30.11.): "Italienisch · 60 Min".
        <Text variant="caption" color="muted" testID={`recipe-card-facts-${recipe.id}`}>
          {facts}
        </Text>
      ) : null}
      {hint ? <Badge label={hint} icon="leaf" tone="success" /> : null}
      {rating !== undefined ? (
        <Row gap={3}>
          <Icon name="star" size={13} color="star" filled />
          <Text variant="caption" color="muted">
            {formatAverage(rating)}
          </Text>
        </Row>
      ) : null}
    </Row>
  );
}
