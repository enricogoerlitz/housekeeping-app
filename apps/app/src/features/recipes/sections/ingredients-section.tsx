import {
  addIngredientToList,
  OfflineError,
  removeRecipeIngredient,
  snapshot,
  useArticles,
  useArticlesById,
} from '@housekeeping/api';
import {
  addPastedRows,
  addVariant,
  articlesToReview,
  chooseRowArticle,
  groupIngredients,
  groupName,
  groupPath,
  groupProblem,
  ingredientArticleName,
  parseAmount,
  ingredientLine,
  ingredientSections,
  ingredientsForVariant,
  keepDuplicateRow,
  moveIngredientAmong,
  openRows,
  MAX_GROUP_LEVELS,
  readViewSave,
  removeIngredient,
  removeIngredientGroup,
  removeVariant,
  renameGroupProblem,
  renameIngredientGroup,
  renameVariant,
  restoreIngredientRows,
  rowArticleName,
  scaleAmount,
  servingsLabel,
  setDefaultVariant,
  validateSectionDraft,
  type Article,
  type Id,
  type IngredientRow,
  type IngredientsDraft,
  type Recipe,
  type RecipeIngredient,
} from '@housekeeping/core';
import {
  Button,
  ChoiceChips,
  Icon,
  IconButton,
  List,
  ListRow,
  Menu,
  Notice,
  ReorderList,
  Row,
  Stack,
  Text,
  toast,
  type ReorderListLabels,
  openKeyboardNow,
} from '@housekeeping/ui';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { ArticleSheet } from '@/features/articles/article-sheet';
import { MergeArticleDialog } from '@/features/articles/merge-article-dialog';
import { confirmFirst } from '@/features/shell/confirm-dialog';
import { OFFLINE_EDIT_HINT, undoAction, useOnlineOnly } from '@/features/shell/offline';
import { features } from '@/lib/features';

import {
  IngredientGroupTree,
  ingredientCountLabel,
  useGroupFolding,
} from '../ingredient-group-tree';
import { GROUP_HINT, IngredientSheet } from '../ingredient-sheet';
import { IngredientsPasteSheet } from '../ingredients-paste-sheet';
import { ServingsStepper } from '../servings-stepper';

import { CopyIngredientsSheet } from './copy-ingredients-sheet';
import { ingredientEmptyLabel } from './ingredient-label';
import { RecipeSection } from './common';
import { OpenRows } from './open-rows';
import { TextSheet } from './text-sheet';
import type { PageEditor } from './use-page-editor';

type RowAction = 'edit' | 'article' | 'up' | 'down' | 'remove';
type ReadAction = 'ingredient' | 'article' | 'remove';
type GroupAction = 'add' | 'group' | 'subgroup' | 'remove';
type VariantAction = 'rename' | 'default' | 'remove';

const ROW_LABELS: ReorderListLabels = {
  handle: (name) => `${name} verschieben`,
  up: (name) => `${name} nach oben`,
  down: (name) => `${name} nach unten`,
  move: (name) => `Platz von ${name} ändern`,
  position: (name, index, total) => `${name}, Position ${index + 1} von ${total}`,
  open: (name) => `${name} bearbeiten`,
};

/**
 * Zutaten (REQ-008) with the portions stepper (display only, AC-028) and the variant choice. Read:
 * the ingredients without group, then each group with its subgroups, each to fold (spec 0023,
 * REQ-004; spec 0077, REQ-002); a tap on an ingredient and ⋯ "Zutat bearbeiten" edit just it and
 * save at once (spec 0107, REQ-004), "Ist alle", "Artikel bearbeiten", "Entfernen" per
 * ingredient; "+ Zutat" and "Mehrere einfügen" save at once (spec
 * 0056, REQ-001, REQ-002; replaces spec 0037, AC-002). In the edit mode: the rows by variant and group
 * (Nachklick 27.11., N-01) with ≡, Menge, Artikel and ⋯, a tap on a row opens it (spec 0095,
 * REQ-007), groups with a ⋯ of their own (spec 0077; "Zutat hinzufügen", spec 0095),
 * "+ Zutat", "Mehrere einfügen", "Aus Rezept übernehmen" (REQ-003) and "+ Variante" (E9).
 */
export function IngredientsSection(props: {
  recipe: Recipe;
  variantId: Id | undefined;
  onVariant: (id: Id) => void;
  servings: number;
  /** The portions stepper; a collection has none (its portions are set in the head). */
  onServings?: (value: number) => void;
  editor: PageEditor;
  /** "Eigene Zutaten" for a collection (spec 0009, E13). */
  title?: string;
}) {
  const { editor, onServings } = props;
  const draft = editor.draft?.ingredients;
  const servings = Number(editor.draft?.head.servings) || props.recipe.servings;
  return (
    <RecipeSection
      title={props.title ?? 'Zutaten'}
      accessory={
        // Nothing to scale without ingredients (review 03.12., finding 19).
        onServings && !draft && props.recipe.ingredients.length > 0 ? (
          <ServingsStepper value={props.servings} onChange={onServings} />
        ) : undefined
      }
      testID="recipe-ingredients"
    >
      {draft ? (
        <IngredientsFields
          recipeId={props.recipe.id}
          draft={draft}
          editor={editor}
          servings={servings}
        />
      ) : (
        <IngredientsRead
          recipe={props.recipe}
          variantId={props.variantId}
          onVariant={props.onVariant}
          servings={props.servings}
          editor={editor}
        />
      )}
    </RecipeSection>
  );
}

function IngredientsRead(props: {
  recipe: Recipe;
  variantId: Id | undefined;
  onVariant: (id: Id) => void;
  servings: number;
  editor: PageEditor;
}) {
  const { recipe, variantId, editor } = props;
  const articles = useArticles();
  const articlesById = useArticlesById();
  const online = useOnlineOnly();
  const folding = useGroupFolding(recipe.id);
  // "+ Zutat" and "Mehrere einfügen" save at once (spec 0056, REQ-001, REQ-002): the window works
  // on the section as stored when it opened.
  const [adding, setAdding] = useState<
    { kind: 'row' | 'paste'; base: IngredientsDraft } | undefined
  >();
  // Spec 0107, REQ-004: a tap on an ingredient (or ⋯ "Zutat bearbeiten") edits just it in its
  // window and saves at once; the page stays in the read view.
  const [editing, setEditing] = useState<{ key: Id; base: IngredientsDraft } | undefined>();
  // ⋯ → "Artikel bearbeiten" (spec 0007, AC-007) and, from there, "Zusammenführen" (REQ-007).
  const [articleFor, setArticleFor] = useState<Id | undefined>();
  const [merging, setMerging] = useState<{ sourceId: Id; targetId: Id } | undefined>();
  // Spec 0076, REQ-010: the new articles one after the other; "Passt so" leads to the next.
  // The number of articles there were at the start, 0 while nothing is reviewed ("Artikel 1 von 3").
  const unreviewed = articlesToReview(recipe.ingredients, articlesById);
  const [reviewing, setReviewing] = useState(0);
  if (reviewing > 0 && unreviewed.length === 0) setReviewing(0);
  const reviewId = reviewing > 0 ? unreviewed[0] : undefined;
  const ingredients = ingredientsForVariant(recipe, variantId);
  const factor = props.servings / recipe.servings;
  const nameOf = (ingredient: RecipeIngredient) => articlesById[ingredient.articleId]?.name ?? '';

  // Offline the tap says why instead (replaces spec 0037, AC-002: no edit mode any more). Spec
  // 0117, REQ-006: the window opens without the keyboard; from the read view one mostly looks at
  // the amount, and the keyboard rose over the page before the window came (V-17).
  const edit = (ingredient: RecipeIngredient) => {
    if (online.disabled) {
      toast.show({ message: online.hint ?? OFFLINE_EDIT_HINT });
      return;
    }
    setEditing({ key: ingredient.id, base: editor.stored().ingredients });
  };
  const add = (kind: 'row' | 'paste') => {
    openKeyboardNow();
    setAdding({ kind, base: editor.stored().ingredients });
  };
  // The rows that can be saved go at once; orange ones open the edit mode afterwards (AC-008).
  // A hint (offline) keeps the window open with what was typed (AC-003).
  const saveAdded = (next: IngredientsDraft, base: IngredientsDraft, close: () => void) => {
    const { section, open } = readViewSave(next, articles);
    const hint = editor.saveNow(section, {
      open,
      saved: section.rows.length - base.rows.length,
    });
    if (hint) toast.show({ message: hint });
    else close();
  };
  // ⋯ → "Entfernen" asks first; "Rückgängig" afterwards is gone (spec 0036, Entscheidung 1).
  const remove = (ingredient: RecipeIngredient) => {
    confirmFirst({
      title: `„${nameOf(ingredient)}“ entfernen?`,
      confirmLabel: 'Entfernen',
      onConfirm: () => {
        try {
          if (removeRecipeIngredient(recipe.id, ingredient.id)) {
            toast.show({ message: `${nameOf(ingredient)} entfernt` });
          }
        } catch (error) {
          if (!(error instanceof OfflineError)) throw error;
        }
      },
      testID: 'confirm-remove-ingredient',
    });
  };
  const onAction = (action: ReadAction, ingredient: RecipeIngredient) => {
    if (action === 'article') setArticleFor(ingredient.articleId);
    else if (action === 'ingredient') edit(ingredient);
    else remove(ingredient);
  };

  const markEmpty = (ingredient: RecipeIngredient) => {
    const restore = snapshot();
    const added = addIngredientToList(recipe.id, ingredient.id);
    if (!added) return;
    toast.show({
      message: `${added.articleName} steht auf der Liste`,
      actionLabel: 'Rückgängig',
      onAction: undoAction(restore),
    });
  };

  return (
    <>
      {unreviewed.length > 0 ? (
        <View style={{ marginBottom: 12 }}>
          <Notice
            icon="circle-alert"
            text={`${unreviewed.length === 1 ? '1 Artikel' : `${unreviewed.length} Artikel`} neu aus Rezepten – stimmen Name, Bereich und Ernährung?`}
            action={
              <Button
                label="Prüfen"
                variant="link"
                size="sm"
                onPress={() => setReviewing(unreviewed.length)}
                testID="recipe-review-articles"
              />
            }
            testID="recipe-needs-review"
          />
        </View>
      ) : null}
      {recipe.variants.length > 0 && variantId ? (
        <View testID="variant-select" style={{ marginBottom: 12 }}>
          <ChoiceChips
            label="Variante"
            testID="variant"
            value={variantId}
            onChange={props.onVariant}
            options={recipe.variants.map((variant) => ({ value: variant.id, label: variant.name }))}
          />
        </View>
      ) : null}
      {ingredients.length === 0 ? (
        <Stack gap={4} style={{ alignItems: 'flex-start' }}>
          <Text color="muted">Noch keine Zutaten.</Text>
          {features.aiRecipes && recipe.kind === 'recipe' ? (
            // Spec 0074, REQ-009: a link or a text fills the draft, saved with „Speichern“.
            <Button
              label="Rezept importieren"
              icon="download"
              variant="link"
              onPress={() => {
                openKeyboardNow();
                editor.start({ kind: 'import' });
              }}
              disabled={online.disabled}
              hint={online.hint}
              testID="recipe-import-empty"
            />
          ) : null}
        </Stack>
      ) : (
        <IngredientGroupTree
          groups={groupIngredients(ingredients)}
          folding={folding}
          testID={(group) => `ingredient-group-${group}`}
        >
          {(part) => (
            <>
              {/* One "+ Zutat" below the list; its window offers the groups (review 03.12., 20). */}
              <List>
                {part.items.map((ingredient) => (
                  <ListRow
                    key={ingredient.id}
                    testID={`ingredient-${ingredient.id}`}
                    onPress={() => edit(ingredient)}
                    // Spec 0197, REQ-011: amount and name can be marked and copied.
                    selectable
                    hint={online.hint}
                    title={<IngredientTitle ingredient={ingredient} factor={factor} />}
                    accessibilityLabel={[
                      ingredientLine(
                        ingredient,
                        articlesById[ingredient.articleId]?.name ?? '',
                        factor,
                      ),
                      ingredient.shoppingNote ? `(${ingredient.shoppingNote})` : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    leading={
                      <Text
                        variant="bodyStrong"
                        selectable
                        style={{ width: 76 }}
                        testID={`ingredient-amount-${ingredient.id}`}
                      >
                        {ingredient.amount ? scaleAmount(ingredient.amount, factor).text : ''}
                      </Text>
                    }
                    controls={
                      <Row gap={0}>
                        {/* ⋯ last in the row (review 03.12., finding 35). */}
                        <IconButton
                          icon="shopping-basket"
                          label={ingredientEmptyLabel(
                            articlesById[ingredient.articleId]?.name ?? '',
                          )}
                          onPress={() => markEmpty(ingredient)}
                          testID={`ingredient-empty-${ingredient.id}`}
                        />
                        <Menu<ReadAction>
                          trigger="icon"
                          icon="ellipsis"
                          label="Mehr"
                          accessibilityLabel={`Mehr zu ${nameOf(ingredient)}`}
                          onChange={(action) => onAction(action, ingredient)}
                          options={[
                            {
                              value: 'ingredient',
                              label: 'Zutat bearbeiten',
                              disabled: online.disabled,
                              hint: online.hint,
                            },
                            {
                              value: 'article',
                              label: 'Artikel bearbeiten',
                              disabled: online.disabled || !articlesById[ingredient.articleId],
                              hint: online.hint,
                            },
                            {
                              value: 'remove',
                              label: 'Entfernen',
                              disabled: online.disabled,
                              hint: online.hint,
                            },
                          ]}
                          testID={`ingredient-menu-${ingredient.id}`}
                        />
                      </Row>
                    }
                  />
                ))}
              </List>
            </>
          )}
        </IngredientGroupTree>
      )}
      <Row gap={16} wrap style={{ marginTop: 8 }}>
        <Button
          label="Zutat"
          icon="plus"
          variant="link"
          onPress={() => add('row')}
          disabled={online.disabled}
          hint={online.hint}
          testID={
            recipe.kind === 'collection'
              ? 'collection-add-ingredient'
              : 'recipe-read-add-ingredient'
          }
        />
        <Button
          label="Mehrere einfügen"
          icon="clipboard-list"
          variant="link"
          onPress={() => add('paste')}
          disabled={online.disabled}
          hint={online.hint}
          testID="recipe-read-paste-ingredients"
        />
      </Row>
      {adding?.kind === 'row' ? (
        <IngredientSheet
          draft={adding.base}
          servingsNote={`für ${servingsLabel(recipe.servings)}`}
          savesAtOnce
          onApply={(next) => saveAdded(next, adding.base, () => setAdding(undefined))}
          onClose={() => setAdding(undefined)}
        />
      ) : null}
      {editing ? (
        <IngredientSheet
          draft={editing.base}
          rowKey={editing.key}
          servingsNote={`für ${servingsLabel(recipe.servings)}`}
          savesAtOnce
          onApply={(next) => saveAdded(next, editing.base, () => setEditing(undefined))}
          onClose={() => setEditing(undefined)}
        />
      ) : null}
      {adding?.kind === 'paste' ? (
        <IngredientsPasteSheet
          onPaste={(rows) =>
            saveAdded(addPastedRows(adding.base, rows), adding.base, () => setAdding(undefined))
          }
          onClose={() => setAdding(undefined)}
        />
      ) : null}
      {reviewId ? (
        // One window for all of them: only its content changes.
        <ArticleSheet
          visible
          articleId={reviewId}
          title={`Artikel ${Math.max(1, reviewing - unreviewed.length + 1)} von ${reviewing}`}
          onClose={() => setReviewing(0)}
          onMerge={(targetId) => {
            setMerging({ sourceId: reviewId, targetId });
            setReviewing(0);
          }}
        />
      ) : null}
      {articleFor ? (
        <ArticleSheet
          visible
          articleId={articleFor}
          onClose={() => setArticleFor(undefined)}
          onMerge={(targetId) => {
            setMerging({ sourceId: articleFor, targetId });
            setArticleFor(undefined);
          }}
        />
      ) : null}
      {merging ? (
        <MergeArticleDialog
          sourceId={merging.sourceId}
          targetId={merging.targetId}
          onCancel={() => setMerging(undefined)}
          onMerged={() => setMerging(undefined)}
        />
      ) : null}
    </>
  );
}

/**
 * What a row of the open section says under its name: Hinweis, Zusatz, new. Variant and group
 * are the headings it stands under (Nachklick 27.11., N-01).
 */
function rowDetail(row: IngredientRow): string | undefined {
  const parts = [
    row.prepNote.trim() || undefined,
    row.shoppingNote.trim() ? `Liste: ${row.shoppingNote.trim()}` : undefined,
    row.article?.kind === 'new' || row.article?.kind === 'hit' ? 'neu' : undefined,
  ];
  return parts.filter(Boolean).join(' · ') || undefined;
}

/** The household article of a row; undefined while it is created only with "Speichern". */
function householdArticleId(draft: IngredientsDraft, key: string): Id | undefined {
  const article = draft.rows.find((row) => row.key === key)?.article;
  if (article?.kind === 'article') return article.articleId;
  return article?.kind === 'hit' && article.hit.kind === 'article' ? article.hit.id : undefined;
}

function rowName(row: IngredientRow, articlesById: Record<Id, Article>): string {
  // Spec 0218, REQ-005 (L15-12): "1 Zwiebel" as on the recipe page.
  const amount = row.amountText.trim();
  const name = ingredientArticleName(rowArticleName(row, articlesById), parseAmount(amount));
  return [amount, name].filter(Boolean).join(' ');
}

type FieldsSheet =
  | { kind: 'row'; key?: string; group?: string; variantId?: Id }
  | { kind: 'paste' }
  | { kind: 'copy' }
  | { kind: 'variant'; id?: Id }
  | { kind: 'group' | 'subgroup'; variantId?: Id; group: string };

/** The window the edit mode opened with ("+ Zutat", ⋯ "Zutat bearbeiten" in the read view). */
function sheetOf(intent: PageEditor['intent']): FieldsSheet | undefined {
  if (intent?.kind === 'ingredient')
    return intent.key ? { kind: 'row', key: intent.key } : { kind: 'row' };
  if (intent?.kind === 'copy') return { kind: 'copy' };
  return undefined;
}

function IngredientsFields(props: {
  recipeId: Id;
  draft: IngredientsDraft;
  editor: PageEditor;
  servings: number;
}) {
  const { draft, editor } = props;
  const articles = useArticles();
  const articlesById = useArticlesById();
  const [sheet, setSheet] = useState<FieldsSheet | undefined>(() => sheetOf(editor.intent));
  const { clearIntent, intent } = editor;
  useEffect(() => {
    if (intent?.kind === 'ingredient' || intent?.kind === 'copy') clearIntent();
  }, [intent, clearIntent]);
  // ⋯ → "Artikel bearbeiten" of a row whose household article exists already (spec 0023, AC-007).
  const [articleFor, setArticleFor] = useState<Id | undefined>();
  const [merging, setMerging] = useState<{ sourceId: Id; targetId: Id } | undefined>();
  const set = (next: IngredientsDraft) => editor.change(next);
  const folding = useGroupFolding(props.recipeId);

  // "Rückgängig" of "Gruppe löschen" comes later: it works on the draft as it stands then, and goes
  // with the edit mode.
  const latest = useRef<{ draft: IngredientsDraft; set: typeof set } | undefined>(undefined);
  const undoShown = useRef(false);
  useLayoutEffect(() => {
    latest.current = { draft, set };
  });
  useEffect(
    () => () => {
      latest.current = undefined;
      if (undoShown.current) toast.hide();
    },
    [],
  );
  // Spec 0077, AC-007: the group with the ingredients of all its levels.
  const removeGroup = (variantId: Id | undefined, group: string) => {
    const after = removeIngredientGroup(draft, variantId, group);
    const count = ingredientCountLabel(draft.rows.length - after.rows.length);
    confirmFirst({
      title: `${count} löschen?`,
      message: `Die Gruppe „${group}“ mit allem, was darin ist.`,
      confirmLabel: 'Löschen',
      // Only the draft changes; "Speichern" of the page needs the network.
      needsNetwork: false,
      onConfirm: () => {
        set(after);
        toast.show({
          message: `${groupName(group)} gelöscht`,
          actionLabel: 'Rückgängig',
          onAction: () => {
            undoShown.current = false;
            const now = latest.current;
            now?.set(restoreIngredientRows(now.draft, draft, after));
          },
          onExpire: () => {
            undoShown.current = false;
          },
        });
        undoShown.current = true;
      },
      testID: 'confirm-remove-group',
    });
  };

  const open = openRows(draft, articles);
  const openKeys = new Set(open.map((row) => row.key));
  const ready = draft.rows.filter((row) => !openKeys.has(row.key));
  const move = (key: string, toIndex: number, shownKeys: readonly string[]) =>
    set(moveIngredientAmong(draft, key, toIndex, shownKeys));

  const variantProblem = (id: Id) => editor.problem('variant', id);
  const rowProblems = draft.rows.flatMap((row) => {
    const message = editor.problem('ingredient', row.key);
    return message ? [`${rowName(row, articlesById) || 'Zutat'}: ${message}`] : [];
  });
  const listProblems = [editor.problem('ingredients'), editor.problem('variants')].filter(
    (message): message is string => message !== undefined,
  );
  const variantSheet = sheet?.kind === 'variant' ? sheet : undefined;
  const renamed = draft.variants.find((variant) => variant.id === variantSheet?.id);

  return (
    <Stack gap={16}>
      {draft.variants.length > 0 ? (
        <View testID="recipe-edit-variants">
          <Text variant="smallStrong" style={{ marginBottom: 6 }}>
            Varianten
          </Text>
          <List>
            {draft.variants.map((variant) => (
              <ListRow
                key={variant.id}
                testID={`recipe-variant-${variant.id}`}
                title={variant.name.trim() || 'Ohne Namen'}
                subtitle={
                  variantProblem(variant.id) ?? (variant.isDefault ? 'Standard' : undefined)
                }
                trailing={
                  <Menu<VariantAction>
                    trigger="icon"
                    icon="ellipsis"
                    label="Mehr"
                    accessibilityLabel={`Mehr zu Variante ${variant.name}`}
                    onChange={(action) => {
                      if (action === 'rename') {
                        openKeyboardNow();
                        setSheet({ kind: 'variant', id: variant.id });
                      } else if (action === 'default') set(setDefaultVariant(draft, variant.id));
                      else set(removeVariant(draft, variant.id));
                    }}
                    options={[
                      { value: 'rename', label: 'Umbenennen' },
                      { value: 'default', label: 'Als Standard', disabled: variant.isDefault },
                      { value: 'remove', label: 'Entfernen' },
                    ]}
                    testID={`recipe-variant-menu-${variant.id}`}
                  />
                }
              />
            ))}
          </List>
        </View>
      ) : null}

      {/* Orange rows first: they keep the section open (AC-032). */}
      <OpenRows
        rows={open}
        onChoose={(key, article) => set(chooseRowArticle(draft, key, article))}
        onRemove={(key) => set(removeIngredient(draft, key))}
        onKeep={(key) => set(keepDuplicateRow(draft, key))}
      />
      {ready.length > 0 ? (
        // Nachklick 27.11., N-01: split by variant and group like the recipe page; a row moves
        // within its part, ⋯ "Zutat bearbeiten" changes its variant or group.
        ingredientSections(ready, draft.variants).map((section) => (
          <View
            key={section.variantId ?? ''}
            style={{ gap: 8 }}
            testID={`recipe-rows-part-${section.variantId ?? 'all'}`}
          >
            {section.title ? (
              <Text variant="smallStrong" color="muted">
                {section.title}
              </Text>
            ) : null}
            <IngredientGroupTree
              groups={section.groups}
              folding={folding}
              testID={(group) => `recipe-group-${group}`}
              action={(group, level) => (
                <Menu<GroupAction>
                  trigger="icon"
                  icon="ellipsis"
                  label="Mehr"
                  accessibilityLabel={`Mehr zu Gruppe ${group}`}
                  onChange={(action) => {
                    if (action === 'remove') {
                      removeGroup(section.variantId, group);
                      return;
                    }
                    openKeyboardNow();
                    // Spec 0095, REQ-007: "Zutat anlegen" with this group (and variant) set.
                    if (action === 'add')
                      setSheet({ kind: 'row', group, variantId: section.variantId });
                    else setSheet({ kind: action, variantId: section.variantId, group });
                  }}
                  options={[
                    { value: 'add', label: 'Zutat hinzufügen' },
                    { value: 'group', label: 'Umbenennen' },
                    {
                      value: 'subgroup',
                      label: 'Untergruppe hinzufügen',
                      disabled: level === MAX_GROUP_LEVELS,
                      hint: level === MAX_GROUP_LEVELS ? 'Höchstens drei Ebenen' : undefined,
                    },
                    { value: 'remove', label: 'Gruppe löschen' },
                  ]}
                  testID={`recipe-group-menu-${group}`}
                />
              )}
            >
              {(part) => {
                const keys = part.items.map((row) => row.key);
                return (
                  <ReorderList
                    items={part.items.map((row) => ({
                      key: row.key,
                      name: rowName(row, articlesById),
                      subtitle: rowDetail(row),
                    }))}
                    onMove={(key, toIndex) => move(key, toIndex, keys)}
                    // Spec 0095, REQ-007: a tap on the name opens "Zutat bearbeiten"; dragging
                    // starts on the handle only, so letting go opens nothing (AC-015).
                    onPress={(key) => {
                      openKeyboardNow();
                      setSheet({ kind: 'row', key });
                    }}
                    labels={ROW_LABELS}
                    trailingMoves
                    trailing={(item, index) => (
                      <Menu<RowAction>
                        trigger="icon"
                        icon="ellipsis"
                        label="Mehr"
                        accessibilityLabel={`Mehr zu ${item.name}`}
                        onChange={(action) => {
                          if (action === 'edit') {
                            openKeyboardNow();
                            setSheet({ kind: 'row', key: item.key });
                          } else if (action === 'article')
                            setArticleFor(householdArticleId(draft, item.key));
                          else if (action === 'remove') set(removeIngredient(draft, item.key));
                          else move(item.key, index + (action === 'up' ? -1 : 1), keys);
                        }}
                        options={[
                          { value: 'edit', label: 'Zutat bearbeiten' },
                          // Greyed out while the article is created only with "Speichern".
                          {
                            value: 'article',
                            label: 'Artikel bearbeiten',
                            disabled: householdArticleId(draft, item.key) === undefined,
                          },
                          { value: 'up', label: 'Nach oben', disabled: index === 0 },
                          {
                            value: 'down',
                            label: 'Nach unten',
                            disabled: index === part.items.length - 1,
                          },
                          { value: 'remove', label: 'Entfernen' },
                        ]}
                        testID={`recipe-row-menu-${item.key}`}
                      />
                    )}
                    testID="recipe-rows"
                  />
                );
              }}
            </IngredientGroupTree>
          </View>
        ))
      ) : open.length === 0 ? (
        <Text color="muted">Noch keine Zutaten.</Text>
      ) : null}

      {[...rowProblems, ...listProblems].map((message) => (
        <Text key={message} variant="small" color="warn">
          {message}
        </Text>
      ))}

      <Row gap={16} wrap>
        <Button
          label="Zutat"
          icon="plus"
          variant="link"
          onPress={() => {
            openKeyboardNow();
            setSheet({ kind: 'row' });
          }}
          testID="recipe-add-ingredient"
        />
        <Button
          label="Mehrere einfügen"
          icon="clipboard-list"
          variant="link"
          onPress={() => {
            // The window's field has the cursor at once: the keyboard comes with the tap (iPhone).
            openKeyboardNow();
            setSheet({ kind: 'paste' });
          }}
          testID="recipe-paste-ingredients"
        />
        <Button
          label="Aus Rezept übernehmen"
          icon="copy"
          variant="link"
          onPress={() => {
            openKeyboardNow();
            setSheet({ kind: 'copy' });
          }}
          testID="recipe-copy-ingredients"
        />
        {/* A collection's own ingredients have no variants (spec 0009, AC-012). */}
        {draft.kind === 'collection' ? null : (
          <Button
            label="Variante"
            icon="plus"
            variant="link"
            onPress={() => {
              openKeyboardNow();
              setSheet({ kind: 'variant' });
            }}
            testID="recipe-add-variant"
          />
        )}
      </Row>

      {sheet?.kind === 'copy' ? (
        <CopyIngredientsSheet
          draft={draft}
          servings={props.servings}
          onApply={(next) => {
            set(next);
            setSheet(undefined);
          }}
          onClose={() => setSheet(undefined)}
        />
      ) : null}
      {sheet?.kind === 'row' ? (
        <IngredientSheet
          draft={draft}
          rowKey={sheet.key}
          group={sheet.group}
          variantId={sheet.variantId}
          servingsNote={`für ${servingsLabel(props.servings)}`}
          onApply={(next) => {
            set(next);
            setSheet(undefined);
          }}
          onClose={() => setSheet(undefined)}
        />
      ) : null}
      {articleFor ? (
        <ArticleSheet
          visible
          articleId={articleFor}
          onClose={() => setArticleFor(undefined)}
          onMerge={(targetId) => {
            setMerging({ sourceId: articleFor, targetId });
            setArticleFor(undefined);
          }}
        />
      ) : null}
      {merging ? (
        <MergeArticleDialog
          sourceId={merging.sourceId}
          targetId={merging.targetId}
          onCancel={() => setMerging(undefined)}
          onMerged={() => setMerging(undefined)}
        />
      ) : null}
      {sheet?.kind === 'paste' ? (
        <IngredientsPasteSheet
          onPaste={(rows) => {
            set(addPastedRows(draft, rows));
            setSheet(undefined);
          }}
          onClose={() => setSheet(undefined)}
        />
      ) : null}
      {sheet?.kind === 'group' ? (
        <TextSheet
          title="Gruppe umbenennen"
          label="Name"
          placeholder="z. B. Tomatensoße"
          initial={sheet.group}
          hint={GROUP_HINT}
          check={(name) => renameGroupProblem(draft, sheet.variantId, sheet.group, name)}
          onApply={(name) => {
            set(renameIngredientGroup(draft, sheet.variantId, sheet.group, name));
            setSheet(undefined);
          }}
          onClose={() => setSheet(undefined)}
          testID="recipe-group-sheet"
        />
      ) : null}
      {sheet?.kind === 'subgroup' ? (
        // A group is there through its ingredients, so the first one follows at once.
        <TextSheet
          title={`Untergruppe in „${groupName(sheet.group)}“`}
          label="Name"
          placeholder="z. B. Waffeln"
          hint="Danach wählst du die erste Zutat."
          continues
          initial=""
          check={(name) =>
            groupPath(name) === '' ? 'Name fehlt' : groupProblem(`${sheet.group}/${name}`)
          }
          onApply={(name) => {
            openKeyboardNow();
            setSheet({
              kind: 'row',
              group: groupPath(`${sheet.group}/${name}`),
              variantId: sheet.variantId,
            });
          }}
          onClose={() => setSheet(undefined)}
          testID="recipe-subgroup-sheet"
        />
      ) : null}
      {variantSheet ? (
        <VariantSheet
          draft={draft}
          variantId={renamed?.id}
          onApply={(next) => {
            set(next);
            setSheet(undefined);
          }}
          onClose={() => setSheet(undefined)}
        />
      ) : null}
    </Stack>
  );
}

/** "+ Variante" and ⋯ → "Umbenennen": the name is checked like "Fertig" checks it (E8). */
function VariantSheet(props: {
  draft: IngredientsDraft;
  variantId?: Id;
  onApply: (draft: IngredientsDraft) => void;
  onClose: () => void;
}) {
  const { draft } = props;
  const [id] = useState(() => props.variantId ?? crypto.randomUUID());
  const current = draft.variants.find((variant) => variant.id === props.variantId);
  const withName = (name: string) =>
    current ? renameVariant(draft, id, name) : addVariant(draft, name, id);
  return (
    <TextSheet
      title={current ? 'Variante umbenennen' : 'Neue Variante'}
      label="Name"
      placeholder="z. B. mit Garnelen"
      initial={current?.name ?? ''}
      check={(name) =>
        validateSectionDraft(withName(name)).find(
          (problem) => problem.field === 'variant' && problem.key === id,
        )?.message ??
        (current
          ? undefined
          : validateSectionDraft(withName(name)).find((problem) => problem.field === 'variants')
              ?.message)
      }
      onApply={(name) => props.onApply(withName(name.trim()))}
      onClose={props.onClose}
      testID="recipe-variant-sheet"
    />
  );
}

/**
 * The article's name, the Hinweis after "·" (only for cooking, spec 0007, AC-011) and the default
 * "Zusatz" that goes onto the shopping list: "Frischkäse · zimmerwarm (Philadelphia)" (AC-012).
 */
function IngredientTitle(props: { ingredient: RecipeIngredient; factor: number }) {
  const { ingredient } = props;
  const article = useArticlesById()[ingredient.articleId];
  // Spec 0196, AC-008: "1 Zwiebel" after the scaled amount.
  const scaled = ingredient.amount ? scaleAmount(ingredient.amount, props.factor) : undefined;
  return (
    <View>
      {/* Content to copy stays selectable, unlike the controls around it (spec 0019, AC-002). */}
      <Text variant="rowTitle" selectable>
        {ingredientArticleName(article?.name ?? '', scaled)}
        {ingredient.prepNote ? (
          <Text variant="body" testID={`ingredient-prep-note-${ingredient.id}`}>
            {' · '}
            {ingredient.prepNote}
          </Text>
        ) : null}
        {ingredient.shoppingNote ? (
          <Text variant="body" color="muted" testID={`ingredient-shopping-note-${ingredient.id}`}>
            {' '}
            ({ingredient.shoppingNote})
          </Text>
        ) : null}
      </Text>
      {ingredient.shoppingNote ? (
        <Row gap={4}>
          <Icon name="shopping-basket" size={13} color="muted" />
          <Text variant="caption" color="muted">
            Zusatz für die Einkaufsliste
          </Text>
        </Row>
      ) : null}
    </View>
  );
}
