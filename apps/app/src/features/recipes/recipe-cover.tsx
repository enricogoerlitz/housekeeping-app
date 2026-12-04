import {
  useArticlesById,
  useCollectionContents,
  usePhoto,
  useRecipeImage,
  type PhotoSize,
} from '@housekeeping/api';
import {
  coverPhotos,
  defaultImagePrompt,
  galleryItems,
  mainIngredientNames,
  recipeImageContext,
  type Recipe,
} from '@housekeeping/core';
import {
  KIND_ICONS,
  MediaGallery,
  Photo,
  PhotoCollage,
  PhotoViewer,
  Stack,
  ViewerPhoto,
  type PhotoProps,
} from '@housekeeping/ui';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useOnlineOnly } from '@/features/shell/offline';
import { PHOTO_CORNER, PhotoActionRow } from '@/features/shell/own-photo';
import { PhotoWindow } from '@/features/shell/photo-window';
import { useBlobUri } from '@/features/shell/use-blob-uri';

import { IMAGE_GENERATING, MakeImageButton } from './make-image-button';
import { RecipePhotoStatus, type RecipePhotoState } from './recipe-actions';
import { ExtraPhotoPage, ExtraPhotoTile } from './recipe-extra-photo';
import { GALLERY_LABELS, VideoPage, VideoTile } from './recipe-video';
import { useRecipeImageMaker } from './use-recipe-image';

/** The frame of the page's photo; the videos' posters stand in the same one (spec 0046). */
const PHOTO_ASPECT = 4 / 3;
/** The AI image button on the placeholder, inset like `PHOTO_CORNER`. */
const PHOTO_BOTTOM_CORNER = { position: 'absolute', bottom: 8, right: 8 } as const;

type ImageSource = number | { uri: string };

/**
 * The photos a recipe's or collection's cover shows (spec 0009, E14, core coverPhotos): its own
 * photo, else for a collection those of its first four contained recipes with one, in their
 * order; [] means the placeholder (also without a recipe). Always four image hooks, so the hook
 * order never changes.
 */
export function useCoverSources(
  recipe: Recipe | undefined,
  size: PhotoSize = 'full',
): ImageSource[] {
  const contents = useCollectionContents(recipe?.kind === 'collection' ? recipe.id : undefined);
  const covers = recipe ? coverPhotos(recipe, contents) : [];
  const first = useRecipeImage(covers[0], size);
  const second = useRecipeImage(covers[1], size);
  const third = useRecipeImage(covers[2], size);
  const fourth = useRecipeImage(covers[3], size);
  return useMemo(
    () =>
      [first, second, third, fourth].filter(
        (source): source is ImageSource => source !== undefined,
      ),
    [first, second, third, fourth],
  );
}

type CoverProps = { recipe: Recipe; size?: PhotoSize } & Omit<PhotoProps, 'source'>;

/**
 * The cover of a recipe or a collection (E14): a recipe shows its photo or the sample photo; a
 * collection its own photo, the collage of its recipes' photos, or the stack placeholder. Small
 * covers ask for the preview (`size="thumb"`, spec 0071).
 */
export function RecipeCover(props: CoverProps) {
  if (props.recipe.kind === 'collection') return <CollectionCover {...props} />;
  return <PlainCover {...props} />;
}

function PlainCover(props: CoverProps) {
  const { recipe, size, ...frame } = props;
  const image = useRecipeImage(recipe, size);
  return <Photo placeholderIcon={KIND_ICONS.recipe} {...frame} source={image} />;
}

function CollectionCover(props: CoverProps) {
  const { recipe, size, ...frame } = props;
  const sources = useCoverSources(recipe, size);
  return <PhotoCollage {...frame} sources={sources} />;
}

/**
 * The photo of the page with its save state; a collection's cover is its collage (E14). A tap
 * shows it on the whole screen, "Foto ändern" right under it opens the window "Foto" (spec 0036,
 * REQ-008, REQ-009; spec 0039, REQ-001), which the ⋯ menu opens too; under a sample photo too.
 * The recipe's videos follow the photo in a gallery (spec 0046, REQ-003); without a photo it
 * starts with the first video; a video plays only on the whole screen (REQ-004). On the whole
 * screen photo and videos swipe like the gallery (spec 0056, REQ-003). Without photo and video the
 * placeholder stands on every width (spec 0070, AC-046; replaces spec 0056, REQ-005). A recipe
 * without a photo makes its AI image with one tap on the placeholder (spec 0082, REQ-005).
 */
export function RecipePhoto(props: {
  recipe: Recipe;
  photo: RecipePhotoState;
  style?: { flex: number };
  /** "Teilen" at the right end of the photo's row (spec 0042, REQ-004). */
  onShare?: () => void;
  /** The photo "Speichern" will set: a chosen AI suggestion (spec 0040, AC-010). */
  pending?: Blob;
  /** Over the photo's top right corner, e.g. "Auswahl" (spec 0070, AC-036). */
  corner?: ReactNode;
  /** Where an AI image goes on a recipe that is only a draft (spec 0082, REQ-005). */
  keepMadeImage?: (photo: Blob) => void;
}) {
  const online = useOnlineOnly();
  const articlesById = useArticlesById();
  const image = useRecipeImage(props.recipe);
  const covers = useCoverSources(props.recipe);
  const pendingUri = useBlobUri(props.pending);
  const maker = useRecipeImageMaker(props.recipe, { keep: props.keepMadeImage });
  const sources = pendingUri
    ? [{ uri: pendingUri }]
    : props.recipe.kind === 'collection'
      ? covers
      : image
        ? [image]
        : [];
  // The own photo loads from the device after the recipe and its videos are known; its page
  // stands in front meanwhile, so the gallery never opens on a video that the photo then pushes
  // aside (spec 0046, AC-021; Safari keeps the snapped page in view).
  const ownPhoto = usePhoto(props.recipe.kind === 'recipe' ? props.recipe.photoPath : undefined);
  // An own photo not there yet (loading, or offline not on the device) keeps its frame, so title
  // and content never move when it appears (spec 0071, REQ-012).
  const ownPending =
    !pendingUri && props.recipe.kind === 'recipe' && !!props.recipe.photoPath && !image;
  const items = galleryItems(
    props.recipe.kind === 'recipe' ? props.recipe : { videos: props.recipe.videos },
    sources.length > 0 || ownPending,
  );
  // The page the full-screen viewer shows; `play` when a video's tile opened it (AC-013).
  const [viewer, setViewer] = useState<{ index: number; play: boolean }>();
  const [shown, setShown] = useState(0);
  const openViewer = (index: number, play: boolean) => {
    setShown(index);
    setViewer({ index, play });
  };
  const cover = pendingUri ? (
    <Photo
      source={{ uri: pendingUri }}
      aspectRatio={PHOTO_ASPECT}
      alt={props.recipe.title}
      testID="recipe-photo-pending"
    />
  ) : (
    <RecipeCover
      recipe={props.recipe}
      aspectRatio={PHOTO_ASPECT}
      alt={props.recipe.title}
      loading={ownPending && ownPhoto.loading}
      loadingLabel="Foto wird geladen"
      generating={maker?.making ? IMAGE_GENERATING : undefined}
      testID="recipe-photo"
    />
  );
  // A placeholder only shows, with the AI image button while it has no photo; a photo opens the
  // viewer.
  const photo =
    sources.length === 0 ? (
      <View key="photo">
        {cover}
        {maker && !maker.making ? (
          <View style={PHOTO_BOTTOM_CORNER}>
            <MakeImageButton onPress={maker.make} testID="recipe-make-image" />
          </View>
        ) : null}
      </View>
    ) : (
      <Pressable
        key="photo"
        accessibilityRole="button"
        accessibilityLabel={`Foto von ${props.recipe.title} groß anzeigen`}
        onPress={() => openViewer(0, false)}
        testID="recipe-photo-zoom"
        style={(state) => ({ opacity: state.pressed ? 0.85 : 1 })}
      >
        {cover}
      </Pressable>
    );
  return (
    <Stack gap={4} style={props.style}>
      <View>
        <MediaGallery aspectRatio={PHOTO_ASPECT} labels={GALLERY_LABELS} testID="recipe-gallery">
          {items.map((item, at) =>
            item.kind === 'photo' ? (
              photo
            ) : item.kind === 'extra' ? (
              <ExtraPhotoTile
                key={item.key}
                recipe={props.recipe}
                path={item.path}
                index={item.index}
                aspectRatio={PHOTO_ASPECT}
                onOpen={() => openViewer(at, false)}
                testID={`recipe-extra-photo-${item.index}`}
              />
            ) : (
              <VideoTile
                key={item.key}
                recipe={props.recipe}
                video={item.video}
                index={item.index}
                aspectRatio={PHOTO_ASPECT}
                onPlay={() => openViewer(at, true)}
                testID={`recipe-video-${item.index}`}
              />
            ),
          )}
        </MediaGallery>
        {props.corner ? <View style={PHOTO_CORNER}>{props.corner}</View> : null}
      </View>
      {viewer ? (
        <PhotoViewer
          sources={sources}
          alt={props.recipe.title}
          closeLabel="Schließen"
          onClose={() => setViewer(undefined)}
          pages={{
            content: items.map((item, at) =>
              item.kind === 'photo' ? (
                <ViewerPhoto key="photo" sources={sources} alt={props.recipe.title} />
              ) : item.kind === 'extra' ? (
                <ExtraPhotoPage key={item.key} path={item.path} alt={props.recipe.title} />
              ) : (
                <VideoPage
                  key={item.key}
                  recipe={props.recipe}
                  video={item.video}
                  index={item.index}
                  active={shown === at}
                  autoplay={viewer.play && viewer.index === at}
                  testID={`recipe-viewer-video-${item.index}`}
                />
              ),
            ),
            initialIndex: viewer.index,
            labels: GALLERY_LABELS,
            onIndexChange: setShown,
          }}
          testID="recipe-photo-viewer"
        />
      ) : null}
      <PhotoActionRow
        // A sample photo shows too: "Foto ändern"; only an own one can be removed (in the window).
        hasPhoto={sources.length > 0 || ownPending}
        // Nothing replaces the photo while its AI image is made (spec 0082, REQ-005).
        disabled={online.disabled || props.photo.busy !== undefined || maker?.making === true}
        hint={online.hint}
        onChange={props.photo.change}
        onAdd={props.photo.add}
        onShare={props.onShare}
        testPrefix="recipe"
      />
      <RecipePhotoStatus photo={props.photo} />
      {props.photo.windowOpen ? (
        <PhotoWindow
          current={props.recipe.kind === 'collection' ? covers[0] : image}
          hasPhoto={!!props.recipe.photoPath}
          templatePath={props.recipe.photoPath}
          name={props.recipe.title}
          aiPrompt={defaultImagePrompt(
            props.recipe.title,
            props.recipe.kind === 'recipe' ? mainIngredientNames(props.recipe, articlesById) : [],
          )}
          aiContext={recipeImageContext(props.recipe, articlesById)}
          placeholderIcon={props.recipe.kind === 'collection' ? 'layers' : 'chef-hat'}
          aspectRatio={PHOTO_ASPECT}
          onApply={props.photo.apply}
          onRemove={props.photo.removeConfirmed}
          onClose={props.photo.closeWindow}
          testPrefix="recipe"
        />
      ) : null}
      {props.photo.addWindowOpen ? (
        <PhotoWindow
          title="Weiteres Foto"
          current={undefined}
          hasPhoto={false}
          // The cover is the template for a further photo (spec 0071, AC-019).
          templatePath={props.recipe.photoPath}
          name={props.recipe.title}
          aiPrompt={defaultImagePrompt(
            props.recipe.title,
            mainIngredientNames(props.recipe, articlesById),
          )}
          aiContext={recipeImageContext(props.recipe, articlesById)}
          placeholderIcon="chef-hat"
          aspectRatio={PHOTO_ASPECT}
          onApply={props.photo.applyAdd}
          onRemove={() => {}}
          onClose={props.photo.closeAddWindow}
          testPrefix="recipe-add"
        />
      ) : null}
    </Stack>
  );
}
