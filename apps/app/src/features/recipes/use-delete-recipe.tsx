import {
  deleteRecipe,
  discardRecipePhoto,
  OfflineError,
  recipeDeletionListShare,
  recipeDeletionSummary,
} from '@housekeeping/api';
import {
  deletedNotice,
  deletionListQuestion,
  recipeDeletionQuestion,
  type Recipe,
} from '@housekeeping/core';
import { Button, Sheet, Stack, Text, toast } from '@housekeeping/ui';
import { useState, type ReactNode } from 'react';

import { confirmFirst } from '@/features/shell/confirm-dialog';
import { useOnlineOnly } from '@/features/shell/offline';

/** How long the page takes to slide out (the stack's 300 ms and a frame or two). */
const LEAVE_MS = 400;

/**
 * ⋯ → "Löschen" on the page of a recipe or a collection (spec 0008, AC-043; spec 0009, AC-032)
 * asks first (spec 0036, Entscheidung 1): „„Lasagne“ löschen?“, or, when ingredients of the
 * entries that go stand on the list, "Zutaten auch von der Liste nehmen" (preselected), "Nur
 * löschen", "Abbrechen" (spec 0023, Decision 15; spec 0021, REQ-015). Then back to "Essen" and
 * the notice naming the planned entries that went (spec 0023, REQ-012); the own photo goes once
 * the server confirmed (E5); a refusal brings everything back (AC-045). `dialog` renders the
 * window with the list question.
 */
export function useDeleteRecipe(
  recipe: Recipe,
  onBack: () => void,
  /** true once this page deletes its recipe and leaves. */
  onDeleting: (leaving: boolean) => void,
): { remove: () => void; dialog: ReactNode } {
  const online = useOnlineOnly();
  const [asking, setAsking] = useState<{ entries: number; ingredients: number }>();
  // Spec 0215, REQ-013 (L14-03): the question names what goes besides and what stays as text.
  const summary = () => {
    const counts = recipeDeletionSummary(recipe.id);
    return counts ? recipeDeletionQuestion(counts) : undefined;
  };

  const run = (withList: boolean) => {
    setAsking(undefined);
    onDeleting(true);
    // Spec 0114, REQ-002 (R-20): the page leaves first. The deletion re-renders every list of
    // the household; started in the same moment, it held the page still for a second on a phone
    // and the slide then jumped out in two frames.
    onBack();
    setTimeout(() => {
      let done;
      try {
        done = deleteRecipe(recipe.id, { withList });
      } catch (error) {
        if (!(error instanceof OfflineError)) throw error;
        toast.show({ message: `Offline – „${recipe.title}“ ist nicht gelöscht` });
        return;
      }
      if (!done) return;
      toast.show({
        // "Lasagne gelöscht · 2 geplante Einträge entfallen · 3 Zutaten von der Liste genommen ·
        // auch aus 1 Sammlung entfernt" (spec 0023, REQ-012, Decision 15).
        message: deletedNotice(recipe.title, {
          entries: done.entries,
          ingredients: done.ingredients,
          collections: done.collections,
        }),
      });
      void discardRecipePhoto(done);
    }, LEAVE_MS);
  };

  const remove = () => {
    if (online.disabled) return;
    const share = recipeDeletionListShare(recipe.id);
    if (share && share.ingredients > 0) setAsking(share);
    else {
      confirmFirst({
        title: `„${recipe.title}“ löschen?`,
        message: summary(),
        confirmLabel: 'Löschen',
        onConfirm: () => run(false),
        testID: 'confirm-delete-recipe',
      });
    }
  };

  const dialog = asking ? (
    <Sheet
      visible
      size="s"
      title={`${recipe.title} löschen?`}
      onClose={() => setAsking(undefined)}
      testID="recipe-delete-dialog"
      footer={
        <Stack gap={8}>
          <Button
            label="Zutaten auch von der Liste nehmen"
            full
            disabled={online.disabled}
            hint={online.hint}
            onPress={() => run(true)}
            testID="recipe-delete-with-list"
          />
          <Button
            label="Nur löschen"
            variant="secondary"
            full
            disabled={online.disabled}
            hint={online.hint}
            onPress={() => run(false)}
            testID="recipe-delete-only"
          />
          <Button
            label="Abbrechen"
            variant="ghost"
            full
            onPress={() => setAsking(undefined)}
            testID="recipe-delete-cancel"
          />
        </Stack>
      }
    >
      <Text testID="recipe-delete-message">
        {[deletionListQuestion(asking), summary()].filter(Boolean).join(' ')}
      </Text>
    </Sheet>
  ) : null;

  return { remove, dialog };
}
