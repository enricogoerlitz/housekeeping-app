import {
  makeRecipeCover,
  removeRecipeExtraPhoto,
  usePhoto,
  WRITE_REJECTED_MESSAGE,
} from '@housekeeping/api';
import type { Recipe } from '@housekeeping/core';
import { IconButton, Photo, Text, useTheme, ViewerPhoto } from '@housekeeping/ui';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { confirmFirst } from '@/features/shell/confirm-dialog';
import { errorMessage } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

// A further own photo in the recipe's gallery (spec 0071, REQ-004): a tap opens the full-screen
// viewer; "Als Titelbild" swaps it with the cover, "Entfernen" asks first, then the photo and its
// file go. Both need the network, like changing the cover.

/** The tile of a further photo in the gallery. */
export function ExtraPhotoTile(props: {
  recipe: Recipe;
  path: string;
  index: number;
  aspectRatio: number;
  onOpen: () => void;
  testID: string;
}) {
  const theme = useTheme();
  const online = useOnlineOnly();
  const photo = usePhoto(props.path);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const label = `Foto ${props.index + 2}`;

  const run = (action: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    action()
      .catch((caught: unknown) => setError(errorMessage(caught, WRITE_REJECTED_MESSAGE)))
      .finally(() => setBusy(false));
  };
  const cover = () => run(() => makeRecipeCover(props.recipe.id, props.path));
  const remove = () =>
    confirmFirst({
      title: 'Foto entfernen?',
      message: 'Das Foto wird gelöscht.',
      confirmLabel: 'Entfernen',
      testID: `${props.testID}-remove-confirm`,
      onConfirm: () => run(() => removeRecipeExtraPhoto(props.recipe.id, props.path)),
    });

  return (
    <View
      style={{
        width: '100%',
        aspectRatio: props.aspectRatio,
        borderRadius: theme.shape.radius.photo,
        overflow: 'hidden',
        backgroundColor: theme.colors.surfaceSunken,
      }}
      testID={props.testID}
    >
      <Pressable
        onPress={props.onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${label} von ${props.recipe.title} groß anzeigen`}
        style={(state) => ({ flex: 1, opacity: state.pressed ? 0.85 : 1 })}
        testID={`${props.testID}-zoom`}
      >
        <Photo
          source={photo.uri ? { uri: photo.uri } : undefined}
          loading={photo.loading}
          aspectRatio={props.aspectRatio}
          radius={0}
          alt={props.recipe.title}
        />
      </Pressable>
      <View style={{ position: 'absolute', top: 8, right: 8, flexDirection: 'row', gap: 8 }}>
        {busy ? (
          <View
            style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
            accessibilityLabel="Wird gespeichert …"
          >
            <ActivityIndicator color={theme.colors.accent} />
          </View>
        ) : (
          <>
            <IconButton
              icon="star"
              label={`${label} als Titelbild`}
              variant="soft"
              disabled={online.disabled}
              hint={online.hint}
              onPress={cover}
              testID={`${props.testID}-cover`}
            />
            <IconButton
              icon="trash"
              label={`${label} entfernen`}
              variant="soft"
              disabled={online.disabled}
              hint={online.hint}
              onPress={remove}
              testID={`${props.testID}-remove`}
            />
          </>
        )}
      </View>
      {error ? (
        <View
          style={{
            position: 'absolute',
            left: 8,
            right: 104,
            top: 8,
            padding: 8,
            borderRadius: theme.shape.radius.chip,
            backgroundColor: theme.colors.warnBg,
          }}
        >
          <Text variant="small" color="warn" testID={`${props.testID}-error`}>
            {error}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** The page of a further photo in the full-screen viewer. */
export function ExtraPhotoPage(props: { path: string; alt: string }) {
  const photo = usePhoto(props.path);
  return <ViewerPhoto sources={photo.uri ? [{ uri: photo.uri }] : []} alt={props.alt} />;
}
