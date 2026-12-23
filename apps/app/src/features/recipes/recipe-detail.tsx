import {
  rateRecipe,
  toggleFavorite,
  useArticlesById,
  useCurrentMember,
  useMembers,
  useRecipe,
} from '@housekeeping/api';
import {
  canPutRecipeOnList,
  chooseVariant,
  isUnfinishedRecipe,
  recipeDietChip,
  shownVariantId,
  type Id,
  type Recipe,
  type VariantChoice,
} from '@housekeeping/core';
import {
  Button,
  EmptyState,
  KeepScrollPlace,
  openKeyboardNow,
  Row,
  Screen,
  Stack,
  Text,
  toast,
  useBreakpoint,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { PlanRecipeSheet } from '@/features/meal-plan/plan-recipe-sheet';
import { ChangeProposalNotice } from '@/features/shell/change-proposal';
import { FavoriteButton } from '@/features/shell/favorite-button';
import { MemberRatings } from '@/features/shell/member-ratings';
import { useOnlineOnly } from '@/features/shell/offline';
import { useVisitsJump, VisitList, type SectionRef } from '@/features/shell/visits';
import {
  ItemComments,
  RatingWithComments,
  useCommentLostWhenGone,
} from '@/features/comments/item-comments';
import { PantryCheckSheet } from '@/features/shopping/pantry-check-sheet';
import { SelectionToggle } from '@/features/shell/selection-toggle';
import { shareTarget } from '@/lib/share';
import { originFor, usePageParams } from '@/lib/url-state';
import { useBrowseSwipe } from '@/lib/browse-order';
import { features } from '@/lib/features';

import { AddToCollectionSheet } from './add-to-collection-sheet';
import { unsavedRecipe } from './ai-draft';
import { AiChangeButton, AiPageTools } from './ai-page-tools';
import { CollectionDetailBody } from './collection-detail';
import { RecipeActions, RecipeMoreMenu, useRecipePhoto } from './recipe-actions';
import { ClassificationSection } from './sections/classification-section';
import { HeadSection } from './sections/head-section';
import { IngredientsSection } from './sections/ingredients-section';
import { LinksSection } from './sections/links-section';
import { NotesSection } from './sections/notes-section';
import { DraftBackupNotice, EditControls, EditError } from './sections/edit-controls';
import { StepsSection } from './sections/steps-section';
import { usePageEditor } from './sections/use-page-editor';
import { RecipePrint } from './recipe-print';
import { useRecipePdf } from './use-recipe-pdf';
import { RecipePhoto } from './recipe-cover';
import { RecipeFrame, STACKED_PHOTO_MAX_WIDTH } from './recipe-frame';
import { useDeleteRecipe } from './use-delete-recipe';
import { UnfinishedCard } from './work-out';

export interface RecipeDetailProps {
  recipeId: Id;
  /** "‹ Essen": back to the list, at the same place (AC-015), or to the origin (spec 0019). */
  onBack: () => void;
  /** After "Löschen": `onBack` without leaving the deleted page in the history (spec 0114). */
  onLeave?: () => void;
  /** The origin's name on the back link, "Essen" without one. */
  backLabel: string;
  /** Beside the recipe list on wide screens, ✕ calls `onBack` (spec 0038, AC-001). */
  quick?: boolean;
}

/**
 * A recipe as a whole page in "Essen" (spec 0008, REQ-006, E12): the bar with "‹ Essen", the
 * title once scrolled (phones) and the actions; inside two columns from the desktop breakpoint.
 * The page reads without pens; the one pen at the top opens every block (Kopf, Einordnung, Zutaten,
 * Zubereitung, Notizen, Links) at once, "Speichern" saves them in one step (spec 0037, REQ-001,
 * `usePageEditor`).
 */
export function RecipeDetail(props: RecipeDetailProps) {
  const stored = useRecipe(props.recipeId);
  // Set while this page deletes its own recipe: it leaves instead of showing "gibt es nicht mehr".
  const [leaving, setLeaving] = useState(false);
  // Spec 0088, AC-020 (U-02): the recipe as last shown, so the page leaving after "Löschen" still
  // shows it; empty, it slid out as a blank page.
  const [shown, setShown] = useState(stored);
  if (stored && stored !== shown) setShown(stored);
  // Spec 0203 (Z12-05): deleted on another device while edited with changes: like the calendar's
  // window (spec 0190, decision 7) the edit mode stays with what was typed, until it closes.
  const [editingChanges, setEditingChanges] = useState(false);
  // Spec 0040, AC-001: "Neu → Mit KI ausfüllen" opens a recipe that exists only as a draft.
  const draft = stored ? undefined : unsavedRecipe(props.recipeId);
  const gone = !stored && !draft && !leaving && editingChanges && shown !== undefined;
  const recipe = stored ?? draft ?? (leaving || gone ? shown : undefined);
  // Spec 0220 (Z15-02): a comment typed under it is named as it goes.
  useCommentLostWhenGone('recipe', stored?.id, stored?.title, leaving || gone);
  if (!recipe) {
    if (leaving) return <Screen testID="recipe-screen" tone="essen" />;
    return <RecipeGone onBack={props.onBack} backLabel={props.backLabel} quick={props.quick} />;
  }
  // A collection has its own page at the same address (spec 0009, E13).
  if (recipe.kind === 'collection') {
    return (
      <CollectionDetailBody
        key={recipe.id}
        collection={recipe}
        onBack={props.onBack}
        onLeave={props.onLeave}
        backLabel={props.backLabel}
        quick={props.quick}
        onDeleting={setLeaving}
      />
    );
  }
  // A new recipe starts with fresh local state (portions, variant).
  return (
    <RecipeDetailBody
      key={recipe.id}
      recipe={recipe}
      // Leaving after "Löschen" it is no draft: it shows as it was (AC-020).
      unsaved={!stored && !leaving && !gone}
      gone={gone}
      onEditingChanges={setEditingChanges}
      onBack={props.onBack}
      onLeave={props.onLeave}
      backLabel={props.backLabel}
      quick={props.quick}
      onDeleting={setLeaving}
    />
  );
}

/** AC-021: deleted elsewhere, or an address from another household. */
function RecipeGone(props: { onBack: () => void; backLabel: string; quick?: boolean }) {
  return (
    <RecipeFrame
      quick={props.quick}
      title="Rezept"
      backLabel={props.backLabel}
      onBack={props.onBack}
    >
      <EmptyState
        icon="book-open"
        title="Dieses Rezept gibt es nicht mehr"
        testID="recipe-not-found"
      >
        <Button
          label={`Zu ${props.backLabel}`}
          icon="arrow-left"
          onPress={props.onBack}
          testID="recipe-not-found-back"
        />
      </EmptyState>
    </RecipeFrame>
  );
}

function RecipeDetailBody(props: {
  recipe: Recipe;
  /** Only a draft so far (spec 0040): the page is the edit mode, "Speichern" creates it. */
  unsaved: boolean;
  onBack: () => void;
  onLeave?: () => void;
  backLabel: string;
  quick?: boolean;
  /** true while this page deletes its recipe; false again when the deletion did not start. */
  onDeleting: (leaving: boolean) => void;
  /** Spec 0203 (Z12-05): deleted on another device while edited with changes. */
  gone: boolean;
  /** Whether the edit mode holds changes, so the page can keep them when the recipe goes. */
  onEditingChanges: (changes: boolean) => void;
}) {
  // Phones: swipe to the neighbour in the list it was opened from (spec 0034, REQ-008).
  const browse = useBrowseSwipe();
  const { recipe } = props;
  const router = useRouter();
  const online = useOnlineOnly();
  const me = useCurrentMember();
  const members = useMembers();
  const articlesById = useArticlesById();
  const { bp, isPhone } = useBreakpoint();
  // Beside the list the column is too narrow for two (spec 0038).
  const desktop = bp === 'desktop' && !props.quick;
  // Portions, variant and the windows "Einplanen", "Zur Sammlung" and "Vorratscheck" stand in the
  // address (spec 0019, REQ-013): `/rezept/<id>?portionen=6&fenster=einplanen`. The recipe's own
  // portions are the default and stay out of it.
  const address = usePageParams('rezept');
  const { params } = address;
  const shownServings = params.portionen ?? recipe.servings;
  const setPortions = (value: number) =>
    address.replace({ portionen: value === recipe.servings ? undefined : value });
  // AC-033: a new default after "Fertig" is preselected; a removed variant falls back to it.
  const variantChoice = chooseVariant(recipe, params.variante);
  const setVariantChoice = (choice: VariantChoice) =>
    address.replace({
      variante: choice.variantId === choice.defaultId ? undefined : choice.variantId,
    });
  const windowOf = (fenster: 'einplanen' | 'sammlung' | 'vorratscheck') => ({
    open: params.fenster === fenster,
    set: (open: boolean) =>
      open ? address.open({ fenster }) : address.close({ fenster: undefined }),
  });
  const { open: planning, set: setPlanning } = windowOf('einplanen');
  const { open: addingToCollection, set: setAddingToCollection } = windowOf('sammlung');
  const { open: pantryCheck, set: setPantryCheck } = windowOf('vorratscheck');
  const editor = usePageEditor(recipe, {
    unsaved: props.unsaved,
    onDiscard: props.onBack,
    gone: props.gone,
  });
  // Spec 0071, REQ-006: a draft that is not saved yet keeps its photo for "Speichern".
  const photo = useRecipePhoto(recipe, editor.unsaved ? { pending: editor.choosePhoto } : {});
  const editing = editor.draft !== undefined;
  const { onEditingChanges } = props;
  const editingChanges = editing && editor.changed;
  useEffect(() => {
    onEditingChanges(editingChanges);
    return () => onEditingChanges(false);
  }, [onEditingChanges, editingChanges]);
  // Said once also as a toast: the hint at the top may be scrolled away while one types below.
  const goneHint = `„${recipe.title}“ wurde gelöscht. Dein Text bleibt hier, bis du die Bearbeitung schließt.`;
  useEffect(() => {
    if (props.gone) toast.show({ message: goneHint });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the recipe goes
  }, [props.gone]);
  const phoneEditing = editing && isPhone && !props.quick;
  // Spec 0098, REQ-005: "💬 3" at the top brings "Kommentare" into view.
  const visitsSection: SectionRef = useRef(null);
  const jumpToVisits = useVisitsJump(visitsSection);
  const commentsSection: SectionRef = useRef(null);
  const jumpToComments = useVisitsJump(commentsSection);
  // Spec 0061: whether the page opened on an unfinished recipe ("Ausgearbeitet" after saving).
  // Spec 0216 (K15-02): a draft of the agent or "Mit KI ausfüllen" is new, not worked out.
  const [openedUnfinished] = useState(() => !props.unsaved && isUnfinishedRecipe(recipe));
  // ✨ "Mit KI ändern" is open (spec 0062, REQ-007).
  const [changing, setChanging] = useState(false);
  // While the page is edited nothing leads away without asking (AC-005).
  const swipe = editing ? undefined : browse;
  const back = () => editor.guard(props.onBack);

  const activeVariantId = shownVariantId(recipe, variantChoice);
  // No chip without food (spec 0023, AC-029: only "kein Lebensmittel").
  const diet = recipeDietChip(recipe, activeVariantId, articlesById);
  const shownVariants = activeVariantId
    ? [{ variantId: activeVariantId, portions: shownServings }]
    : [];
  // AC-060: the same rule as the calendar picker (AC-061) — something to buy, or nothing to do.
  const canGoOnList = canPutRecipeOnList(recipe, shownServings, shownVariants);

  // The cooking mode cooks the portions shown here (spec 0018, AC-004).
  // It keeps the recipe's origin, so the highlight stays there (spec 0057, AC-015).
  const startCooking = () => {
    const von = originFor('essen');
    const params = { id: recipe.id, portionen: String(shownServings), ...(von ? { von } : {}) };
    router.push({
      pathname: '/rezept/[id]/kochen',
      params: activeVariantId ? { ...params, variante: activeVariantId } : params,
    });
  };

  const { remove, dialog: deleteDialog } = useDeleteRecipe(
    recipe,
    props.onLeave ?? props.onBack,
    props.onDeleting,
  );

  // Spec 0164: the PDF shows the portions and variant shown here.
  const pdf = useRecipePdf(recipe, { variantId: activeVariantId, servings: shownServings });
  // "Teilen" (spec 0047, REQ-001): only the link to the page.
  const share = () => void shareTarget({ kind: 'recipe', id: recipe.id });
  // Spec 0070, AC-036: "Auswahl" over the photo in the "Auswahlmodus"; a draft is no recipe yet.
  const selectionCorner = editing ? undefined : (
    <SelectionToggle
      kind="recipe"
      itemId={recipe.id}
      name={recipe.title}
      overlay
      testID="recipe-selection"
    />
  );

  const actions = (
    <RecipeActions
      recipe={recipe}
      canGoOnList={canGoOnList}
      onPlan={() => setPlanning(true)}
      onList={() => setPantryCheck(true)}
      onCook={startCooking}
      compact={desktop}
    />
  );

  const headerAtTop = editing ? undefined : (
    <>
      <FavoriteButton
        testID="recipe-favorite"
        active={recipe.favoriteOf.includes(me.id)}
        disabled={online.disabled}
        hint={online.hint}
        onPress={() => toggleFavorite(recipe.id)}
      />
      {desktop ? actions : null}
      {/* Spec 0062, REQ-007: ✨ beside the pen. */}
      <AiChangeButton
        recipe={recipe}
        beside={props.quick}
        onPress={() => setChanging(true)}
        onWorkOut={() => editor.start({ kind: 'ai' })}
      />
    </>
  );
  const headerRight = editing ? (
    <EditControls editor={editor} />
  ) : (
    <>
      <EditControls editor={editor} />
      <RecipeMoreMenu
        recipe={recipe}
        onDelete={remove}
        onAddToCollection={() => setAddingToCollection(true)}
        onPdf={pdf}
        // Without ingredients the empty section offers it already (review 03.12., finding 19).
        {...(features.aiRecipes && recipe.kind === 'recipe' && recipe.ingredients.length > 0
          ? {
              onImport: () => {
                // The window starts on "Prompt" with the cursor (iPhone: the keyboard).
                openKeyboardNow();
                editor.start({ kind: 'import' });
              },
            }
          : {})}
      />
      {deleteDialog}
      {editing ? null : (
        <RecipePrint recipe={recipe} variantId={activeVariantId} servings={shownServings} />
      )}
    </>
  );

  const head = (
    <Stack gap={16} style={{ flex: 1, minWidth: 0 }}>
      <HeadSection
        recipe={recipe}
        desktop={desktop}
        editor={editor}
        // Spec 0196, REQ-004: the head follows the chosen portions.
        servings={shownServings}
      />
      {/* Phones and tablets: right under the title, reachable without scrolling (spec 0056, REQ-004). */}
      {desktop || editing ? null : actions}
      <ClassificationSection
        recipe={recipe}
        diet={diet}
        variantId={activeVariantId}
        editor={editor}
      />
      {editing ? null : (
        <Stack gap={10}>
          <RatingWithComments
            item={recipe}
            kind="recipe"
            onComments={jumpToComments}
            onRatings={jumpToVisits}
            testID="recipe-average"
          />
          <MemberRatings
            ratings={recipe.ratings}
            members={members}
            me={me.id}
            onRate={(stars) => rateRecipe(recipe.id, stars)}
            disabled={online.disabled}
            hint={online.hint}
            testID="recipe-rating"
          />
        </Stack>
      )}
    </Stack>
  );

  const ingredients = (
    <IngredientsSection
      recipe={recipe}
      variantId={activeVariantId}
      onVariant={(id: Id) => setVariantChoice(chooseVariant(recipe, id))}
      servings={shownServings}
      onServings={(value) => setPortions(Math.max(1, value))}
      editor={editor}
    />
  );
  const steps = <StepsSection recipe={recipe} variantId={activeVariantId} editor={editor} />;
  // "Links" stand under "Notizen" (spec 0023, REQ-009).
  const notes = (
    <>
      <NotesSection recipe={recipe} editor={editor} />
      <LinksSection recipe={recipe} editor={editor} />
      {editing ? null : (
        <VisitList
          ref={visitsSection}
          kind="recipe"
          itemId={recipe.id}
          title="Gekocht"
          empty="Noch kein Mal im Kalender. Vergangene Tage stehen dann hier."
          testID="recipe-history"
        />
      )}
      {editing ? null : (
        <ItemComments
          ref={commentsSection}
          kind="recipe"
          itemId={recipe.id}
          testID="recipe-comments"
        />
      )}
    </>
  );

  // An unsaved recipe has no read view: before the draft opens and after "Verwerfen".
  if (props.unsaved && !editing) return <Screen testID="recipe-screen" tone="essen" />;

  return (
    <RecipeFrame
      quick={props.quick}
      // Spec 0088, AC-024 (N-15): beside "Abbrechen" and "Speichern" a phone's bar had room only
      // for "Nudels…" or less; the editor shows the title in its own field, the bar shows none.
      title={phoneEditing ? '' : recipe.title}
      backLabel={props.backLabel}
      onBack={back}
      // Spec 0114, REQ-013 (R-17): one way out of the editor, as on iOS: "Abbrechen" on the left
      // in place of "Zurück", "Speichern" on the right.
      leading={phoneEditing ? <EditControls editor={editor} only="cancel" /> : undefined}
      right={phoneEditing ? <EditControls editor={editor} only="save" /> : headerRight}
      rightAtTop={headerAtTop}
      swipe={swipe}
    >
      {/* Spec 0088, REQ-006: the editor opens and closes where one was reading. */}
      <KeepScrollPlace token={editing}>
        <View testID="recipe-detail" style={{ gap: isPhone ? 24 : 32, paddingTop: 8 }}>
          {/* Spec 0128, REQ-003: what the AI Agent's change puts into the edit mode. */}
          {editor.proposal ? (
            <ChangeProposalNotice proposal={editor.proposal} testID="recipe-change-proposal" />
          ) : null}
          {props.gone ? (
            <Text variant="small" color="warn" testID="recipe-gone-hint">
              {goneHint}
            </Text>
          ) : null}
          <EditError editor={editor} />
          <DraftBackupNotice editor={editor} />
          <AiPageTools
            recipe={recipe}
            editor={editor}
            changing={changing}
            onChangeClose={() => setChanging(false)}
          />
          <UnfinishedCard
            recipe={recipe}
            editor={editor}
            openedUnfinished={openedUnfinished}
            quick={props.quick}
          />
          {desktop ? (
            <>
              <Row gap={32} align="flex-start">
                {/* The videos stand in the photo's gallery (spec 0046, REQ-003). */}
                <RecipePhoto
                  recipe={recipe}
                  photo={photo}
                  onShare={share}
                  corner={selectionCorner}
                  pending={editor.chosenPhoto}
                  keepMadeImage={editor.unsaved ? editor.choosePhoto : undefined}
                  style={{ flex: 1 }}
                />
                {head}
              </Row>
              <Row gap={32} align="flex-start">
                <View style={{ flex: 1, minWidth: 0 }}>{ingredients}</View>
                <Stack gap={32} style={{ flex: 1, minWidth: 0 }}>
                  {steps}
                  {notes}
                </Stack>
              </Row>
            </>
          ) : (
            <>
              <View style={isPhone ? undefined : { maxWidth: STACKED_PHOTO_MAX_WIDTH }}>
                <RecipePhoto
                  recipe={recipe}
                  photo={photo}
                  onShare={share}
                  corner={selectionCorner}
                  pending={editor.chosenPhoto}
                  keepMadeImage={editor.unsaved ? editor.choosePhoto : undefined}
                />
              </View>
              {head}
              {ingredients}
              {steps}
              {notes}
            </>
          )}

          {planning ? <PlanRecipeSheet recipe={recipe} onClose={() => setPlanning(false)} /> : null}
          {addingToCollection ? (
            <AddToCollectionSheet recipe={recipe} onClose={() => setAddingToCollection(false)} />
          ) : null}
          {pantryCheck ? (
            <PantryCheckSheet
              recipes={[{ recipeId: recipe.id, portions: shownServings, variants: shownVariants }]}
              onClose={() => setPantryCheck(false)}
            />
          ) : null}
        </View>
      </KeepScrollPlace>
    </RecipeFrame>
  );
}
