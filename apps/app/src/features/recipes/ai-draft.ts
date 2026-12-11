import {
  generateImagesAsync,
  loadPhotoFromAddress,
  OfflineError,
  preparePhoto,
} from '@housekeeping/api';
import {
  createPageHandover,
  draftPhotoPlan,
  IMAGE_EDIT_MAX_SIDE,
  type AiImageContext,
  type DraftPhotoChoice,
  type Id,
  type PageDraftInput,
  type Recipe,
  type RecipeDraftReply,
  type RecipeSectionDraft,
} from '@housekeeping/core';
import { useSyncExternalStore } from 'react';

import type { ChangeProposal } from '@/features/shell/change-proposal';
import { OFFLINE_EDIT_HINT } from '@/features/shell/offline';

// What "Mit KI ausfüllen" (spec 0040) hands to the recipe page. A new recipe exists only here
// until "Speichern" (AC-001: nothing is in the database before): its page shows it from this
// module and opens the edit mode with the draft. The photo suggestions of "Foto generieren"
// (REQ-003) are made in the background meanwhile and never stored; "Übernehmen" picks one for the
// draft, which saves it with "Speichern" through the usual photo path.

export interface HandedOverDraft {
  input: PageDraftInput;
  /** The photo chosen in "Neu"; saved with "Speichern". */
  photo?: Blob;
}

const unsaved = new Map<Id, Recipe>();
const drafts = new Map<Id, HandedOverDraft>();
/** Spec 0128, decision 5: a change the AI Agent proposed, for the page's edit mode. */
export interface HandedOverChange {
  /** The sections the change touches, with it put in (core recipeChangeSections). */
  sections: RecipeSectionDraft[];
  proposal: ChangeProposal;
}
/**
 * AC-030 (security check, low): only the page opened right now takes it; one no page took is gone
 * after this, so a later normal open of the recipe never starts in the edit mode.
 */
const RECIPE_CHANGE_HANDOVER_MS = 10_000;
const changes = createPageHandover<HandedOverChange>(RECIPE_CHANGE_HANDOVER_MS);
/** The title "Gibt es das schon?" was answered for, so "Speichern" does not ask it again. */
const askedTitles = new Map<Id, string>();

/** "Neu → Mit KI ausfüllen": the recipe as a draft only, opened in the edit mode with `input`. */
export function handOverNewRecipe(recipe: Recipe, input: PageDraftInput, photo?: Blob): void {
  unsaved.set(recipe.id, recipe);
  drafts.set(recipe.id, photo ? { input, photo } : { input });
}

/** The recipe that exists only as a draft, for its page; undefined once saved or never made. */
export function unsavedRecipe(recipeId: Id): Recipe | undefined {
  return unsaved.get(recipeId);
}

/**
 * Spec 0128, REQ-003: "Ändern" of an agent's recipe change. The page opens its edit mode with the
 * sections and says above them what the agent changes; only its "Speichern" writes.
 */
export function handOverRecipeChange(recipeId: Id, change: HandedOverChange): void {
  changes.put(recipeId, change);
}

/** The change waiting for this page, without taking it (the page's first render shows it). */
export function peekRecipeChange(recipeId: Id): HandedOverChange | undefined {
  return changes.peek(recipeId);
}

/** The change handed over for this page, once; call it from an effect, not while rendering. */
export function takeRecipeChange(recipeId: Id): HandedOverChange | undefined {
  return changes.take(recipeId);
}

/** Spec 0076, REQ-008: the question was asked (or had nothing to ask) for this title. */
export function rememberAskedTitle(recipeId: Id, title: string): void {
  askedTitles.set(recipeId, title);
}

export function askedTitle(recipeId: Id): string | undefined {
  return askedTitles.get(recipeId);
}

/** After "Speichern" or "Verwerfen". */
export function forgetUnsavedRecipe(recipeId: Id): void {
  askedTitles.delete(recipeId);
  unsaved.delete(recipeId);
  drafts.delete(recipeId);
}

/** Sign-out: nothing of a recipe that was never saved stays in memory, its photos included. */
export function forgetAllUnsavedRecipes(): void {
  askedTitles.clear();
  unsaved.clear();
  drafts.clear();
  changes.clear();
  for (const recipeId of [...suggestions.keys()]) dismissPhotoSuggestions(recipeId);
}

/** The photo handed over with the draft, without taking it (the page shows it from the start). */
export function peekAiDraftPhoto(recipeId: Id): Blob | undefined {
  return drafts.get(recipeId)?.photo;
}

/** The draft handed over for this page, once; call it from an effect, not while rendering. */
export function takeAiDraft(recipeId: Id): HandedOverDraft | undefined {
  const draft = drafts.get(recipeId);
  drafts.delete(recipeId);
  return draft;
}

// ---------- Photo suggestions (REQ-003) ----------

export interface PhotoSuggestion {
  photo: Blob;
  uri: string;
}

export type PhotoSuggestions =
  | { status: 'loading' }
  /** `input`: the photos given to the AI, offered as the cover (spec 0071, REQ-005). */
  | { status: 'done'; photos: PhotoSuggestion[]; failed: number; source?: 'input' }
  | { status: 'failed'; message: string };

const PHOTO_SUGGESTIONS_FAILED_MESSAGE =
  'Die Fotovorschläge sind gerade nicht gelungen. Du kannst es im Foto-Fenster unter „KI“ noch einmal versuchen.';

const suggestions = new Map<Id, PhotoSuggestions>();
const listeners = new Set<() => void>();
let round = 0;
const rounds = new Map<Id, number>();
/**
 * What the suggestions are made from: the draft's image prompt, its title and description as the
 * context (spec 0052), a TikTok cover; and for "Neu generieren" the person's wish.
 */
interface SuggestionRequest {
  prompt: string;
  context?: AiImageContext;
  coverUrl?: string;
  extra?: string;
}
/** The request of the first round, for "Neu generieren". */
const requests = new Map<Id, SuggestionRequest>();

function set(recipeId: Id, next: PhotoSuggestions | undefined): void {
  const previous = suggestions.get(recipeId);
  if (previous?.status === 'done')
    for (const photo of previous.photos) URL.revokeObjectURL(photo.uri);
  if (next) suggestions.set(recipeId, next);
  else suggestions.delete(recipeId);
  for (const listener of listeners) listener();
}

/**
 * The draft's photo (spec 0065, REQ-003): the photo the plan names, loaded through fetch-image
 * like the web search's „Original“ (spec 0049, AC-042), and whether three suggestions follow.
 * `keepOwn`: a photo chosen in "Neu" stays, so no page photo is loaded and „Original“ makes none.
 */
export async function draftPhoto(
  reply: RecipeDraftReply,
  choice: DraftPhotoChoice,
  options: { keepOwn?: boolean } = {},
): Promise<{ photo?: Blob; generate: boolean }> {
  const plan = draftPhotoPlan(reply, choice);
  if (!plan.pageUrl) return { generate: plan.generate };
  if (options.keepOwn) return { generate: false };
  try {
    return { photo: await preparePhoto(await loadPhotoFromAddress(plan.pageUrl)), generate: false };
  } catch {
    return { generate: plan.generateWhenPageFails };
  }
}

/** A TikTok cover as the reference, shrunk like "Aus diesem Foto"; undefined when it fails. */
async function reference(coverUrl: string | undefined): Promise<Blob | undefined> {
  if (!coverUrl) return undefined;
  try {
    return await preparePhoto(await loadPhotoFromAddress(coverUrl), IMAGE_EDIT_MAX_SIDE);
  } catch {
    return undefined;
  }
}

/**
 * AC-010: three suggestions from the draft's image prompt; with a TikTok link its cover is the
 * model's reference (REQ-006). A newer round for the same recipe replaces an older one.
 */
export function startPhotoSuggestions(recipeId: Id, request: SuggestionRequest): void {
  requests.set(recipeId, request);
  generate(recipeId, request);
}

/**
 * "Neu generieren" (spec 0045, REQ-006): three new suggestions from the draft's image prompt with
 * the person's wish (AC-017), which goes as its own field (spec 0052, AC-011). A photo taken
 * before stays the draft's until another is taken (AC-018): it lives in the editor, not here.
 */
export function regeneratePhotoSuggestions(recipeId: Id, extra: string): void {
  const request = requests.get(recipeId);
  if (!request) return;
  generate(recipeId, { ...request, extra });
}

function generate(recipeId: Id, request: SuggestionRequest): void {
  round += 1;
  const mine = round;
  rounds.set(recipeId, mine);
  set(recipeId, { status: 'loading' });
  void (async () => {
    try {
      const image = await reference(request.coverUrl);
      const result = await generateImagesAsync({
        prompt: request.prompt,
        styles: [],
        ...(image ? { image } : {}),
        ...(request.extra ? { extra: request.extra } : {}),
        ...(request.context ? { context: request.context } : {}),
      });
      if (rounds.get(recipeId) !== mine) return;
      set(recipeId, {
        status: 'done',
        photos: result.images.map((photo) => ({ photo, uri: URL.createObjectURL(photo) })),
        failed: result.failed,
      });
    } catch (error) {
      if (rounds.get(recipeId) !== mine) return;
      set(recipeId, {
        status: 'failed',
        message:
          error instanceof OfflineError ? OFFLINE_EDIT_HINT : PHOTO_SUGGESTIONS_FAILED_MESSAGE,
      });
    }
  })();
}

/**
 * Spec 0071, REQ-005: without a generated or found photo, the photos the AI was given are offered
 * as the cover; nothing is generated and none is chosen until the person takes one.
 */
export function offerInputPhotos(recipeId: Id, photos: readonly Blob[]): void {
  if (photos.length === 0) return;
  rounds.delete(recipeId);
  requests.delete(recipeId);
  set(recipeId, {
    status: 'done',
    source: 'input',
    photos: photos.map((photo) => ({ photo, uri: URL.createObjectURL(photo) })),
    failed: 0,
  });
}

/** Closes the suggestions (saved, discarded, or the person dismissed them). */
export function dismissPhotoSuggestions(recipeId: Id): void {
  rounds.delete(recipeId);
  requests.delete(recipeId);
  set(recipeId, undefined);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePhotoSuggestions(recipeId: Id): PhotoSuggestions | undefined {
  return useSyncExternalStore(
    subscribe,
    () => suggestions.get(recipeId),
    () => undefined,
  );
}
