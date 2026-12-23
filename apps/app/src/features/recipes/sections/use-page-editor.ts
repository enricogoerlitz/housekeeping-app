import {
  createRecipeFromPage,
  OfflineError,
  saveRecipePage,
  setRecipePhoto,
  useCollectionContents,
  WRITE_REJECTED_MESSAGE,
} from '@housekeeping/api';
import {
  addIngredientRows,
  contentsDraft,
  contentsRowsGone,
  fieldToFocus,
  fillPageDraft,
  pageDraft,
  pageDraftChanged,
  pageDraftBackupNotice,
  revertPageDraft,
  pageEditorReducer,
  pastedSaveNotice,
  validatePageDraft,
  withSection,
  type CollectionContent,
  type Id,
  type IngredientRow,
  type OpenDraft,
  type OpenDraftProblem,
  type PageDraft,
  type PageDraftInput,
  type Recipe,
} from '@housekeeping/core';
import { toast, useBackLayer } from '@housekeeping/ui';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from 'react';
import { BackHandler, Platform } from 'react-native';

import { useHideSelectionFab } from '@/features/selection/fab-hidden';
import type { ChangeProposal } from '@/features/shell/change-proposal';
import { discardFirst } from '@/features/shell/confirm-dialog';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { createUnlessKnown } from '@/features/shell/known-entries';
import { OFFLINE_EDIT_HINT, undoAction } from '@/features/shell/offline';
import {
  readPageDraftBackup,
  removePageDraftBackup,
  writePageDraftBackup,
} from '@/lib/page-draft-backup';

import {
  askedTitle,
  dismissPhotoSuggestions,
  forgetUnsavedRecipe,
  peekAiDraftPhoto,
  peekRecipeChange,
  takeAiDraft,
  takeRecipeChange,
} from '../ai-draft';
import { useOpenRecipe } from '../navigation';
import { takeHandedOverRows } from './ingredient-handover';

// The edit mode of the recipe and collection page (spec 0037, REQ-001): the pen at the top opens
// every section at once (core pageDraft), "Speichern" sends the changed sections in one step
// (api saveRecipePage, one transaction) and stays open with the message when the server refuses
// (AC-004); "Abbrechen" and leaving the page ask "Änderungen verwerfen?" when something changed
// (AC-005). The state changes only through core pageEditorReducer.

/**
 * What the edit mode opens with: a window of a section, e.g. "+ Zutat" in the read view (AC-002)
 * or "+ Link" (spec 0047, REQ-003); `ai` is "Mit KI ausfüllen" searching the title at once
 * ("Ausarbeiten", spec 0061, REQ-004); `import` is "Rezept importieren" of the reading page, the
 * same window on „Prompt“ for a link or a text (spec 0074, REQ-009).
 */
export type EditIntent =
  | { kind: 'ingredient'; key?: string }
  | { kind: 'recipes' }
  | { kind: 'copy' }
  | { kind: 'link' }
  | { kind: 'ai' }
  | { kind: 'import' };

const CHANGED_MEANWHILE_NOTICE =
  'Das Rezept wurde zwischendurch geändert. Deine Änderungen gelten, die übrigen bleiben.';
/** How long "Rezept geändert · Rückgängig" stands after "Übernehmen" (Nachklick 27.11.). */
const APPLIED_UNDO_MS = 10_000;

export interface PageEditor {
  /** The page as edited; undefined = the page only reads. */
  draft: PageDraft | undefined;
  saving: boolean;
  /** Why "Speichern" did not save: offline, refused (AC-004). */
  error: string | undefined;
  /** The pen, "+ Zutat", "+ Rezept", "+ Link": opens the edit mode, optionally with a window (AC-002). */
  start: (intent?: EditIntent) => void;
  /** The window the edit mode opened with; the section takes it once (clearIntent). */
  intent: EditIntent | undefined;
  clearIntent: () => void;
  /** Every change of a section's fields; nothing is sent. */
  change: (draft: OpenDraft) => void;
  /** "Speichern" (AC-003). */
  save: () => void;
  /** "Abbrechen": asks first when something changed (AC-005). */
  cancel: () => void;
  /** Leaving the page (back link): asks first when something changed (AC-005), then `leave`. */
  guard: (leave: () => void) => void;
  /** "+ Rezept" while editing a collection: the recipes the window put in join "Enthält". */
  addContents: (contents: readonly CollectionContent[]) => void;
  /**
   * A draft from outside, e.g. "Mit KI ausfüllen" (spec 0040): fills the page in the edit mode
   * without saving (core fillPageDraft); the photo is saved after "Speichern" through the usual
   * photo path. The person checks it and saves or discards it.
   */
  load: (input: PageDraftInput, photo?: Blob, options?: { replace?: boolean }) => void;
  /**
   * The page as `load` would fill it, without opening it (spec 0049): the "after" of the
   * Änderungsansicht.
   */
  filled: (input: PageDraftInput, options?: { replace?: boolean; change?: boolean }) => PageDraft;
  /** The Änderungsansicht's result (spec 0049, REQ-005): the edit mode opens with it, unsaved. */
  adopt: (draft: PageDraft) => void;
  /** The page as it stands: the edit mode's draft, else as stored (spec 0062). */
  page: () => PageDraft;
  /**
   * "Übernehmen" of "Mit KI ändern" (spec 0062, REQ-008): saves `draft` from the reading page at
   * once, then "Rezept geändert" with "Rückgängig". A draft with problems, offline or a refusal
   * opens the edit mode with it and the reason instead (AC-033, AC-034); nothing is lost.
   */
  apply: (draft: PageDraft, photo?: Blob) => void;
  /** The photo "Speichern" will set (a chosen AI suggestion, spec 0040 AC-010); none = keep. */
  chosenPhoto: Blob | undefined;
  choosePhoto: (photo: Blob | undefined) => void;
  /** The recipe exists only as this draft (spec 0040, AC-001): "Speichern" creates it. */
  unsaved: boolean;
  /** The message for a field after a failed "Speichern" ("Titel fehlt"). */
  problem: (field: OpenDraftProblem['field'], key?: string) => string | undefined;
  /**
   * Spec 0189, REQ-002 (F10-09): the ref of the text field showing `field`'s problem; a failed
   * "Speichern" gives the first such field the cursor within the tap, as "Titel fehlt" elsewhere.
   */
  fieldRef: (field: OpenDraftProblem['field']) => (input: Focusable | null) => void;
  /** The page as stored, every section: what the read view's windows start from (spec 0056). */
  stored: () => PageDraft;
  /**
   * "+ Zutat", "Mehrere einfügen" and "+ Link" in the read view (spec 0056, REQ-001, REQ-002):
   * saves this one section of the stored page at once. `open` rows (orange) open the edit mode
   * once the rest is saved; `saved` counts the new rows for the notice. Returns why nothing was
   * sent (offline, a problem) for the window to show; a refusal opens the edit mode with the
   * section and the message (AC-004).
   */
  saveNow: (
    section: OpenDraft,
    options?: { open?: readonly IngredientRow[]; saved?: number },
  ) => string | undefined;
  /**
   * Spec 0128, REQ-003: the AI Agent's change this edit mode opened with ("Der Agent ändert");
   * gone after "Speichern" (which tells the card) or "Abbrechen" (nothing saved).
   */
  proposal: ChangeProposal | undefined;
  /** A kept draft of this recipe from before (spec 0056, REQ-006), offered while reading. */
  backup: { notice: string; resume: () => void; discard: () => void } | undefined;
  /** The edit mode holds something not saved yet. */
  changed: boolean;
  /** Spec 0203 (Z12-05): deleted on another device while edited; nothing saves any more. */
  gone: boolean;
}

/** A text field's input as its ref sees it. */
interface Focusable {
  focus: () => void;
}

let idSeq = 0;
const newId = (): Id => `draft-${++idSeq}-${Date.now().toString(36)}`;

// Spec 0174, REQ-002 (F6-06): the question of every window, also for a recipe never saved.
function asked(onDiscard: () => void): void {
  discardFirst(true, onDiscard);
}

/** A tap on ✎ this soon after saving was meant for "Speichern". */
const SECOND_TAP_MS = 500;

export function usePageEditor(
  recipe: Recipe,
  options: {
    /** Spec 0040, AC-001: the recipe is not stored yet ("Neu → Mit KI ausfüllen"). */
    unsaved?: boolean;
    /** Leaves the page after "Verwerfen" of an unsaved recipe: there is nothing to show. */
    onDiscard?: () => void;
    /** Spec 0203 (Z12-05): the recipe was deleted on another device while edited. */
    gone?: boolean;
  } = {},
): PageEditor {
  const recipeId = recipe.id;
  const unsaved = options.unsaved === true;
  const openRecipe = useOpenRecipe();
  // Empty for a recipe; "Enthält" of a collection.
  const contents = useCollectionContents(recipeId);
  const [state, dispatch] = useReducer(pageEditorReducer, {});
  const [intent, setIntent] = useState<EditIntent>();
  // Spec 0128: from the first render, like the handed-over photo; the effect below takes it.
  const [proposal, setProposal] = useState<ChangeProposal | undefined>(
    () => peekRecipeChange(recipeId)?.proposal,
  );
  // The photo handed over with a draft ("Neu → Mit KI ausfüllen", spec 0049 AC-014: the photo of
  // the page found on the web) shows as the pending photo from the first render.
  const [handedPhoto] = useState(() => peekAiDraftPhoto(recipeId));
  const photo = useRef<Blob | undefined>(handedPhoto);
  const [chosenPhoto, setChosenPhoto] = useState<Blob | undefined>(handedPhoto);
  const choosePhoto = useCallback((next: Blob | undefined) => {
    photo.current = next;
    setChosenPhoto(next);
  }, []);
  // What the save's answer reopens with when rows stay open; synced after each commit.
  const latest = useRef({ recipe, contents });
  useLayoutEffect(() => {
    latest.current = { recipe, contents };
  });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Spec 0071, AC-003: ✎ comes to where "Speichern" was; the second tap of a hurried finger opened
  // the editor again, under the note "Gespeichert". Only that: after "Abbrechen" ✎ opens at once,
  // and so does everything that opens the editor for a purpose ("Mit KI ausarbeiten").
  const savedAt = useRef(0);
  const changed = state.draft !== undefined && pageDraftChanged(state.draft);
  // Spec 0056, REQ-006: a changed draft is kept in the tab; saved or discarded it goes. A recipe
  // that is only a draft (spec 0040) is not kept: after a reload it is gone anyway.
  const [kept, setKept] = useState(() => (unsaved ? undefined : readPageDraftBackup(recipeId)));
  useEffect(() => {
    if (unsaved || !state.draft) return;
    if (changed) writePageDraftBackup(state.draft);
    else removePageDraftBackup(recipeId);
  }, [unsaved, state.draft, changed, recipeId]);
  const close = useCallback(() => {
    photo.current = undefined;
    setChosenPhoto(undefined);
    setIntent(undefined);
    dismissPhotoSuggestions(recipeId);
    removePageDraftBackup(recipeId);
    setKept(undefined);
    setProposal(undefined);
    dispatch({ type: 'close' });
  }, [recipeId]);
  const onDiscard = options.onDiscard;
  // "Verwerfen" of a recipe that was never saved: it is gone, and so is its page.
  const discard = useCallback(() => {
    close();
    if (!unsaved) return;
    forgetUnsavedRecipe(recipeId);
    onDiscard?.();
  }, [close, unsaved, recipeId, onDiscard]);

  const start = useCallback(
    (next?: EditIntent) => {
      if (!next && Date.now() - savedAt.current < SECOND_TAP_MS) return;
      setIntent(next);
      if (!state.draft) dispatch({ type: 'open', draft: pageDraft(recipe, contents) });
    },
    [state.draft, recipe, contents],
  );

  const cancel = useCallback(() => {
    if (!state.draft || state.saving) return;
    if (changed) asked(discard);
    else discard();
  }, [state.draft, state.saving, changed, discard]);

  const guard = useCallback(
    (leave: () => void) => {
      if (!state.draft || !changed) {
        if (unsaved) forgetUnsavedRecipe(recipeId);
        leave();
        return;
      }
      asked(() => {
        close();
        if (unsaved) forgetUnsavedRecipe(recipeId);
        leave();
      });
    },
    [state.draft, changed, close, unsaved, recipeId],
  );

  /** Spec 0040, AC-001: only now the recipe comes into being, with every section in one step. */
  const create = (draft: PageDraft) => {
    let created: ReturnType<typeof createRecipeFromPage>;
    try {
      created = createRecipeFromPage(draft);
    } catch (error) {
      dispatch({
        type: 'failed',
        error:
          error instanceof OfflineError ? OFFLINE_EDIT_HINT : errorMessage(error, FAILED_MESSAGE),
      });
      return;
    }
    const pendingPhoto = photo.current;
    forgetUnsavedRecipe(recipeId);
    if (pendingPhoto) void setRecipePhoto(recipeId, pendingPhoto).catch(() => {});
    savedAt.current = Date.now();
    close();
    if (created.open.length > 0) {
      const next = pageDraft(latest.current.recipe, latest.current.contents);
      dispatch({
        type: 'open',
        draft: withSection(next, addIngredientRows(next.ingredients, created.open)),
      });
    }
  };

  // Spec 0189, REQ-002: the text fields that show a problem, for the cursor after "Speichern".
  const [fields] = useState(() => {
    const inputs = new Map<OpenDraftProblem['field'], Focusable>();
    const refs = new Map<OpenDraftProblem['field'], (input: Focusable | null) => void>();
    return {
      ref: (field: OpenDraftProblem['field']) => {
        let ref = refs.get(field);
        if (!ref) {
          ref = (input) => {
            if (input) inputs.set(field, input);
            else inputs.delete(field);
          };
          refs.set(field, ref);
        }
        return ref;
      },
      focus: (problems: readonly OpenDraftProblem[]) => {
        const field = fieldToFocus(problems, new Set(inputs.keys()));
        if (field) inputs.get(field)?.focus();
      },
    };
  });

  const gone = options.gone === true;
  const save = () => {
    const draft = state.draft;
    if (!draft || state.saving || gone) return;
    const invalid = validatePageDraft(draft);
    if (invalid.length > 0) {
      dispatch({ type: 'invalid' });
      fields.focus(invalid);
      return;
    }
    // A contained recipe taken out on another device meanwhile: its changes would go nowhere.
    if (
      draft.contents &&
      contentsRowsGone(
        draft.contents,
        contents.map((content) => content.row),
      )
    ) {
      dispatch({
        type: 'change',
        draft: withSection(draft, {
          ...contentsDraft(recipe, contents),
          section: 'contents',
        }),
      });
      dispatch({ type: 'failed', error: WRITE_REJECTED_MESSAGE });
      return;
    }
    if (unsaved) {
      const title = draft.head.title;
      // Spec 0076, REQ-008; not again for the title already asked when it was taken over.
      if (askedTitle(recipeId) === title) create(draft);
      else
        createUnlessKnown({
          kind: 'recipe',
          name: title,
          onCreate: () => create(draft),
          // The draft stays underneath: "Zurück" returns to it.
          onOpen: (id) => openRecipe(id),
        });
      return;
    }
    let result: ReturnType<typeof saveRecipePage>;
    try {
      result = saveRecipePage(draft);
    } catch (error) {
      dispatch({
        type: 'failed',
        error:
          error instanceof OfflineError ? OFFLINE_EDIT_HINT : errorMessage(error, FAILED_MESSAGE),
      });
      return;
    }
    // Gone meanwhile: the page shows "gibt es nicht mehr".
    if (!result) {
      close();
      return;
    }
    const { open } = result;
    const pendingPhoto = photo.current;
    const proposed = proposal;
    dispatch({ type: 'saving' });
    result.confirmed.then(
      ({ changedMeanwhile }) => {
        if (pendingPhoto) void setRecipePhoto(recipeId, pendingPhoto).catch(() => {});
        // Spec 0128, AC-008: the agent's line says "Übernommen", also when the page has gone.
        proposed?.onSaved();
        if (!mounted.current) return;
        setProposal(undefined);
        if (open.length > 0) {
          // An article deleted meanwhile: the rest is saved, these rows stay open.
          const now = latest.current;
          const next = pageDraft(now.recipe, now.contents);
          photo.current = undefined;
          dispatch({
            type: 'open',
            draft: withSection(next, addIngredientRows(next.ingredients, open)),
          });
        } else {
          savedAt.current = Date.now();
          close();
        }
        // Spec 0172, REQ-001: „Speichern“ says nothing; only a change from elsewhere is news.
        if (changedMeanwhile) toast.show({ message: CHANGED_MEANWHILE_NOTICE });
      },
      () => {
        // AC-004: nothing is saved; the edit mode stays with the draft and the message.
        if (mounted.current) dispatch({ type: 'failed', error: WRITE_REJECTED_MESSAGE });
      },
    );
  };

  // "Rückgängig" (decision 6): the page as stored now, with the values from before.
  const undo = (before: PageDraft) => {
    const now = latest.current;
    const result = saveRecipePage(revertPageDraft(before, pageDraft(now.recipe, now.contents)));
    if (!result) return;
    result.confirmed.then(
      () => toast.show({ message: 'Änderung zurückgenommen' }),
      () => {},
    );
  };

  const apply = (draft: PageDraft, newPhoto?: Blob) => {
    if (state.draft || state.saving) return;
    const before = pageDraft(recipe, contents);
    const editInstead = (error?: string) => {
      if (newPhoto) choosePhoto(newPhoto);
      dispatch({ type: 'open', draft });
      dispatch(error ? { type: 'failed', error } : { type: 'invalid' });
    };
    if (validatePageDraft(draft).length > 0) {
      editInstead();
      return;
    }
    let result: ReturnType<typeof saveRecipePage>;
    try {
      result = saveRecipePage(draft);
    } catch (error) {
      editInstead(
        error instanceof OfflineError ? OFFLINE_EDIT_HINT : errorMessage(error, FAILED_MESSAGE),
      );
      return;
    }
    if (!result) return;
    const { open } = result;
    result.confirmed.then(
      ({ changedMeanwhile }) => {
        if (newPhoto) void setRecipePhoto(recipeId, newPhoto).catch(() => {});
        if (!mounted.current) return;
        if (open.length > 0) {
          // An article deleted meanwhile: the rest is saved, these rows stay open.
          const now = latest.current;
          const next = pageDraft(now.recipe, now.contents);
          dispatch({
            type: 'open',
            draft: withSection(next, addIngredientRows(next.ingredients, open)),
          });
          return;
        }
        toast.show({
          message: changedMeanwhile ? CHANGED_MEANWHILE_NOTICE : 'Rezept geändert',
          actionLabel: 'Rückgängig',
          onAction: undoAction(() => undo(before)),
          // Nachklick 27.11.: an AI change is checked on the page first; 5 s were too short.
          duration: APPLIED_UNDO_MS,
        });
      },
      () => {
        if (mounted.current) editInstead(WRITE_REJECTED_MESSAGE);
      },
    );
  };

  // "Neues Rezept" with orange rows: the edit mode opens with them. Taken after the commit, so a
  // render thrown away during the navigation cannot use them up (spec 0018, E-01).
  const openHandedOverRows = useEffectEvent(() => {
    // "Neu → Mit KI ausfüllen" (spec 0040): the edit mode opens with the AI's draft.
    // Spec 0128, REQ-003: "Ändern" of the AI Agent's change: the sections it touches, unsaved.
    const change = takeRecipeChange(recipeId);
    if (change) {
      dispatch({
        type: 'open',
        draft: change.sections.reduce(withSection, pageDraft(recipe, contents)),
      });
      return;
    }
    const handed = takeAiDraft(recipeId);
    if (handed) {
      if (handed.photo) photo.current = handed.photo;
      dispatch({
        type: 'open',
        draft: fillPageDraft(pageDraft(recipe, contents), handed.input, newId),
      });
      return;
    }
    const rows = takeHandedOverRows(recipeId);
    if (!rows) return;
    const draft = pageDraft(recipe, contents);
    dispatch({
      type: 'open',
      draft: withSection(draft, addIngredientRows(draft.ingredients, rows)),
    });
  });
  useEffect(() => openHandedOverRows(), []);

  // Android back and Escape on the web: like "Abbrechen" while the page is edited. An open window
  // or menu closes itself first.
  const onBack = useEffectEvent(() => {
    if (!state.draft) return false;
    cancel();
    return true;
  });
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => onBack());
    return () => back.remove();
  }, []);
  const editing = state.draft !== undefined;
  // Spec 0190, AC-008 (A11-02, D11-01): the browser's Back ends the edit mode first, the way
  // "Abbrechen" does, asking where something changed; a window open over the page closes before.
  useBackLayer(editing, cancel);
  useHideSelectionFab(editing);
  // Reloading or closing the tab with changes asks the browser's own question.
  const onUnload = useEffectEvent((event: BeforeUnloadEvent) => {
    if (changed) event.preventDefault();
  });
  const onEscape = useEffectEvent(() => onBack());
  useEffect(() => {
    if (!editing || Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
    let pressed = false;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      pressed = true;
    };
    // Spec 0224, REQ-003: asked as the key goes up, like the list's detail (spec 0215, REQ-005).
    // Not in the capture phase: a window opened there would take the same key as its own.
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !pressed) return;
      pressed = false;
      onEscape();
    };
    const unload = (event: BeforeUnloadEvent) => onUnload(event);
    // Capture phase: react-native-web's TextInput stops its key events from bubbling.
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('beforeunload', unload);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('beforeunload', unload);
    };
  }, [editing]);

  // Stable, so the section can call it from an effect; nothing new changes nothing.
  const addContents = useCallback(
    (next: readonly CollectionContent[]) => dispatch({ type: 'contents', contents: next }),
    [],
  );
  const clearIntent = useCallback(() => setIntent(undefined), []);

  // The read view saves one section at once (spec 0056): from the page as stored, so only that
  // section's new rows go out and another device's changes elsewhere stay (AC-005).
  const saveNow: PageEditor['saveNow'] = (section, nowOptions = {}) => {
    const page = withSection(pageDraft(recipe, contents), section);
    let result: ReturnType<typeof saveRecipePage>;
    try {
      result = saveRecipePage(page);
    } catch (error) {
      return error instanceof OfflineError
        ? OFFLINE_EDIT_HINT
        : errorMessage(error, FAILED_MESSAGE);
    }
    if (!result) return undefined;
    const { open } = result;
    result.confirmed.then(
      ({ changedMeanwhile }) => {
        if (!mounted.current) return;
        const rows = [...open, ...(nowOptions.open ?? [])];
        if (rows.length > 0) {
          // After the save, so the edit mode's draft has the rows just saved (Entscheidung 3).
          const now = latest.current;
          const next = pageDraft(now.recipe, now.contents);
          dispatch({
            type: 'open',
            draft: withSection(next, addIngredientRows(next.ingredients, rows)),
          });
        }
        toast.show({
          message:
            pastedSaveNotice(nowOptions.saved ?? 0, rows) ??
            (changedMeanwhile ? CHANGED_MEANWHILE_NOTICE : 'Gespeichert'),
        });
      },
      () => {
        // AC-004: nothing is saved; the edit mode opens with what was typed and the message.
        if (!mounted.current) return;
        dispatch({ type: 'open', draft: page });
        dispatch({ type: 'failed', error: WRITE_REJECTED_MESSAGE });
      },
    );
    return undefined;
  };

  const problems = state.attempted && state.draft ? validatePageDraft(state.draft) : [];
  return {
    draft: state.draft,
    saving: state.saving === true,
    error: state.error,
    start,
    intent,
    clearIntent,
    change: (draft) => {
      if (state.draft) dispatch({ type: 'change', draft: withSection(state.draft, draft) });
    },
    save,
    cancel,
    guard,
    addContents,
    load: (input, newPhoto, loadOptions) => {
      const base = state.draft ?? pageDraft(recipe, contents);
      if (newPhoto) choosePhoto(newPhoto);
      dispatch({
        type: 'open',
        draft: fillPageDraft(base, input, newId, { replace: loadOptions?.replace === true }),
      });
    },
    filled: (input, fillOptions) =>
      fillPageDraft(state.draft ?? pageDraft(recipe, contents), input, newId, {
        replace: fillOptions?.replace === true,
        change: fillOptions?.change === true,
      }),
    adopt: (draft) => dispatch({ type: 'open', draft }),
    page: () => state.draft ?? pageDraft(recipe, contents),
    apply,
    chosenPhoto,
    choosePhoto,
    unsaved,
    problem: (field, key) =>
      problems.find((problem) => problem.field === field && problem.key === key)?.message,
    fieldRef: fields.ref,
    stored: () => pageDraft(recipe, contents),
    saveNow,
    changed,
    gone,
    proposal: state.draft ? proposal : undefined,
    backup:
      kept && !state.draft
        ? {
            notice: pageDraftBackupNotice(kept.savedAt, new Date()),
            resume: () => {
              dispatch({ type: 'open', draft: kept.draft });
              setKept(undefined);
            },
            discard: () => {
              removePageDraftBackup(recipeId);
              setKept(undefined);
            },
          }
        : undefined,
  };
}
