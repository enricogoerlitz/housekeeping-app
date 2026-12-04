import { usePhoto } from '@housekeeping/api';
import type { Activity, PlanEntryPhoto } from '@housekeeping/core';
import { KIND_ICONS, PhotoCollage } from '@housekeeping/ui';
import { View } from 'react-native';

import { useActivityIcon } from '@/features/activities/activity-photo';
import { useCoverSources } from '@/features/recipes/recipe-cover';

/** Narrow enough that the window stays about the entry, wide enough to recognise the dish. */
const MAX_WIDTH = 280;

/**
 * The photo at the top of a plan entry's window, centred (spec 0047, REQ-004): a recipe's own or
 * sample photo, a collection's photo or collage, a restaurant's or an activity's own photo. Only
 * where there is a picture: no placeholder, no empty frame (AC-016). An own photo still on its way
 * keeps its frame in the final size, breathing like on the recipe page, and fades in there (spec
 * 0082, REQ-001; spec 0071, REQ-012); offline and not on the device its symbol stands in it.
 */
export function EntryPhoto(props: { photo: PlanEntryPhoto; name: string; activity?: Activity }) {
  const { photo } = props;
  const recipe = photo.kind === 'recipe' ? photo.recipe : undefined;
  const covers = useCoverSources(recipe);
  const ownPath = recipe ? recipe.photoPath : photo.kind === 'place' ? photo.photoPath : undefined;
  const own = usePhoto(ownPath);
  const activityIcon = useActivityIcon(props.activity);
  const sources = recipe ? covers : own.uri ? [{ uri: own.uri }] : [];
  if (sources.length === 0 && !ownPath) return null;
  const placeholderIcon = recipe
    ? recipe.kind === 'collection'
      ? KIND_ICONS.collection
      : KIND_ICONS.recipe
    : props.activity
      ? activityIcon
      : KIND_ICONS.restaurant;
  return (
    <View testID="entry-photo" style={{ width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' }}>
      <PhotoCollage
        sources={sources}
        aspectRatio={recipe ? 4 / 3 : 16 / 9}
        alt={props.name}
        placeholderIcon={placeholderIcon}
        loading={sources.length === 0 && own.loading}
        loadingLabel="Foto wird geladen"
      />
    </View>
  );
}
