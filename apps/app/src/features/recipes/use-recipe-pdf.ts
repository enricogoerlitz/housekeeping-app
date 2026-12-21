import { loadPhoto, photoSource, useArticlesById, useToday } from '@housekeeping/api';
import { recipePdfContent, type Id, type Recipe } from '@housekeeping/core';
import { DEFAULT_THEME_ID, getTheme, toast } from '@housekeeping/ui';
import { Asset } from 'expo-asset';
import { useRef } from 'react';
import { Platform } from 'react-native';

import { downloadBlob } from '@/lib/download';
import { shareFile } from '@/lib/share';

import { renderRecipePdf, type RecipePdfColors } from './recipe-pdf';

// Spec 0164: "Als PDF herunterladen" and "Als PDF teilen" in the recipe's ⋯. The PDF is made on
// the device from the cache and the photo store, so both work offline.

export type RecipePdfAction = 'download' | 'share';

const FAILED = 'Das PDF ließ sich nicht erstellen.';

/** The light Markthalle theme, as the app looks by default (Decision 4). */
function pdfColors(): RecipePdfColors {
  const { colors } = getTheme(DEFAULT_THEME_ID, 'light');
  return {
    text: colors.text,
    muted: colors.textMuted,
    accent: colors.accent,
    border: colors.border,
  };
}

/**
 * The main photo as bytes (REQ-005): the household's own from the device or downloaded, else the
 * bundled sample photo of the demo (web: its address on our own origin). Nothing when neither
 * loads — the PDF then has no photo (AC-016).
 */
async function photoBytes(recipe: Recipe): Promise<Uint8Array | undefined> {
  try {
    if (recipe.photoPath) {
      const own = await loadPhoto(recipe.photoPath, 'full');
      if (own) return new Uint8Array(await own.arrayBuffer());
    }
    const sample = photoSource(recipe.photo);
    if (sample === undefined || Platform.OS !== 'web') return undefined;
    const uri = Asset.fromModule(sample).uri;
    const response = await fetch(uri);
    return response.ok ? new Uint8Array(await response.arrayBuffer()) : undefined;
  } catch {
    return undefined;
  }
}

/** Makes the PDF of what the page shows and downloads or shares it. */
export function useRecipePdf(
  recipe: Recipe,
  view: { variantId: Id | undefined; servings: number },
): (action: RecipePdfAction) => void {
  const articlesById = useArticlesById();
  const today = useToday();
  // One PDF at a time: a second tap while the first is made does nothing.
  const busy = useRef(false);

  const make = async () => {
    const content = recipePdfContent({
      recipe,
      articleName: (id) => articlesById[id]?.name ?? '',
      variantId: view.variantId,
      servings: view.servings,
      today,
    });
    const blob = await renderRecipePdf(content, await photoBytes(recipe), pdfColors());
    return { blob, fileName: content.fileName, title: content.title };
  };

  const run = async (action: RecipePdfAction) => {
    let made: Awaited<ReturnType<typeof make>>;
    try {
      made = await make();
    } catch {
      toast.show({ message: FAILED });
      return;
    }
    const { blob, fileName, title } = made;
    if (action === 'download') {
      if (!downloadBlob(blob, fileName)) toast.show({ message: FAILED });
      return;
    }
    const file = new File([blob], fileName, { type: 'application/pdf' });
    const result = await shareFile(file, title);
    if (result === 'unsupported') {
      toast.show({
        message: downloadBlob(blob, fileName)
          ? 'Teilen geht hier nicht – PDF heruntergeladen'
          : FAILED,
      });
    } else if (result === 'refused') {
      // The tap was too long ago for the browser (AC-020): the next tap is a new one.
      toast.show({
        message: 'PDF ist fertig',
        actionLabel: 'Teilen',
        onAction: () => void shareFile(file, title),
      });
    }
  };

  return (action) => {
    if (busy.current) return;
    busy.current = true;
    void run(action).finally(() => {
      busy.current = false;
    });
  };
}
