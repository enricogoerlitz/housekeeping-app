// Transport over supabase-js: one RPC per call, answers validated with Zod, errors classified.
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  AgentDeleteReplySchema,
  AgentHandoverEditReplySchema,
  AgentHandoverReplySchema,
  AgentLoadReplySchema,
  SearchIndexReplySchema,
  AgentStatusReplySchema,
  AgentStopReplySchema,
  AiImageReplySchema,
  EquipmentRecognitionReplySchema,
  WorkoutCaptureReplySchema,
  PlacePreviewReplySchema,
  WebSearchReplySchema,
  AiSearchResultSchema,
  AssistantReplySchema,
  RecipeDraftReplySchema,
  FetchVideoReplySchema,
  ResolveMapsLinkReplySchema,
  type PullResult,
} from '@housekeeping/core';
import { z } from 'zod';

import { withCompositeIds } from './db/tables';
import {
  AddResultSchema,
  AdjustResultSchema,
  ApplyChangesResultSchema,
  SavedRecipePageSchema,
  AssignAreaResultSchema,
  CheckResultSchema,
  ClearedItemsSchema,
  DeletedArticleSchema,
  DeletedPlaceSchema,
  DeletedRecipeSchema,
  ManualAmountResultSchema,
  MergeArticlesResultSchema,
  MergeAreasResultSchema,
  NotAvailableResultSchema,
  PackResultSchema,
  LaterResultSchema,
  StartRunResultSchema,
  WorkoutSaveResultSchema,
  EquipmentPhotoPathsSchema,
  workoutDocument,
  RawPullResultSchema,
  RemovedRecipeVideoSchema,
  RestoredRecipeSchema,
  TransportError,
  classifyError,
  isRolledBack,
  type Transport,
} from './transport';

type RpcReply = {
  data: unknown;
  error: { message: string; code?: string; details?: string } | null;
  status: number;
};

/** storage-js answers `{ data, error }`; a refused request has `status` and `statusCode`. */
type StorageReply = { data: unknown; error: unknown };

/**
 * storage-js 2.119: `download(path, options, parameters)` hands `parameters` to fetch (HTTP cache
 * mode, abort signal); `upload` takes no fetch parameters, so an upload cannot be cancelled.
 */
interface StorageBucketLike {
  upload(
    path: string,
    body: Blob,
    options: { contentType: string; upsert: boolean; cacheControl: string },
  ): PromiseLike<StorageReply>;
  download(
    path: string,
    options: Record<string, never>,
    parameters: { cache: 'no-store'; signal: AbortSignal },
  ): PromiseLike<StorageReply>;
  remove(paths: string[]): PromiseLike<StorageReply>;
}

/** The private bucket of the photos (supabase/migrations/…_storage_household_media.sql). */
const MEDIA_BUCKET = 'household-media';
/** The private bucket of the recipe videos (spec 0043, …_recipe_video.sql). */
const VIDEO_BUCKET = 'household-videos';
/** The private bucket of the PDFs of calendar entries (spec 0238, …_entry_pdfs.sql). */
const DOCUMENT_BUCKET = 'household-documents';

/** Storage status (from the answer's body: the HTTP status is 400 for most refusals) → code. */
const STORAGE_CODES: Record<number, string> = {
  403: 'access_denied',
  404: 'not_found',
  409: 'already_exists',
  413: 'too_large',
  415: 'invalid_mime',
};

/** A storage-js error: with an answer it is classified by its status, without one it is the network. */
function classifyStorageError(error: unknown): TransportError {
  const fields = (typeof error === 'object' && error !== null ? error : {}) as {
    status?: unknown;
    statusCode?: unknown;
  };
  if (typeof fields.status !== 'number') return new TransportError('transient', 'network', 0);
  const fromBody = Number(fields.statusCode);
  const status = Number.isInteger(fromBody) && fromBody > 0 ? fromBody : fields.status;
  return classifyError(status, { message: STORAGE_CODES[status] ?? '', code: '' });
}

interface ChannelLike {
  on(type: 'broadcast', filter: { event: string }, handler: () => void): ChannelLike;
  subscribe(callback?: (status: string) => void): unknown;
}

/** The part of supabase-js the transport uses. */
export interface SupabaseLike {
  rpc(
    fn: string,
    args: Record<string, unknown>,
  ): { abortSignal(signal: AbortSignal): PromiseLike<RpcReply> };
  channel(topic: string, options: { config: { private: boolean } }): ChannelLike;
  removeChannel(channel: ChannelLike): Promise<unknown>;
  realtime: { setAuth(): Promise<void> };
  functions: {
    invoke(
      name: string,
      options: { body: unknown; signal?: AbortSignal },
    ): Promise<{ data: unknown; error: FunctionError | null }>;
  };
  storage: { from(bucket: string): StorageBucketLike };
}

/** supabase-js `FunctionsHttpError` carries the response; fetch and relay errors carry none. */
interface FunctionError {
  name?: string;
  message: string;
  context?: { status?: number; json?: () => Promise<unknown> };
}

/**
 * supabase-js types `rpc` per generated function; the RPCs of spec 0003 are added by migrations
 * that land in parallel, so the transport calls them by name and validates every answer instead.
 */
export function fromSupabaseClient(client: SupabaseClient): SupabaseLike {
  return client as unknown as SupabaseLike;
}

export interface SupabaseTransportOptions {
  /** A call that takes longer counts as a transient failure. */
  timeoutMs?: number;
  /** The same for photo uploads and downloads (up to 2 MiB). */
  mediaTimeoutMs?: number;
}

/**
 * Spec 0040, Entscheidung 4: the server reads the links (10 s) and gives the model 60 s with one
 * more try; the three images get 45 s each, in parallel. The app waits a little longer than that.
 */
const AI_DRAFT_TIMEOUT_MS = 80_000;
const AI_IMAGE_TIMEOUT_MS = 55_000;
/** Spec 0134, Entscheidung 11: ai-equipment gives Foundry 30 s for both tries together. */
const AI_EQUIPMENT_TIMEOUT_MS = 40_000;
/** Spec 0135: ai-workout-capture gives Foundry 45 s for both tries together (up to 4 pictures). */
const AI_WORKOUT_CAPTURE_TIMEOUT_MS = 55_000;
/**
 * Spec 0049: a search asks Serper and maybe Brave (8 s each) and reads up to six recipe pages
 * (6 s); a place preview reads the website (6 s) and gives the model 30 s.
 */
const WEB_SEARCH_TIMEOUT_MS = 30_000;
/** One pass of `search-embeddings` gives Foundry 25 s (spec 0078). */
const SEARCH_INDEX_TIMEOUT_MS = 40_000;
const PLACE_PREVIEW_TIMEOUT_MS = 45_000;
/**
 * Spec 0043, AC-001: the server reads the page (10 s), loads the video (60 s) and uploads it; the
 * app waits up to 90 s. A video of up to 50 MB downloads within 2 minutes.
 */
const FETCH_VIDEO_TIMEOUT_MS = 90_000;
/**
 * Spec 0066: until the stream starts the server checks the chat and may create a
 * conversation (a few Foundry calls); the answer itself streams for up to 120 s. Deleting walks
 * every answer of a chat.
 */
const AGENT_START_TIMEOUT_MS = 30_000;
const AGENT_LOAD_TIMEOUT_MS = 30_000;
const AGENT_DELETE_TIMEOUT_MS = 90_000;
/** Spec 0075, REQ-018: one model run over the whole chat, up to 90 s. */
const AGENT_HANDOVER_TIMEOUT_MS = 120_000;
const VIDEO_DOWNLOAD_TIMEOUT_MS = 120_000;
/** 10 MB over a slow phone connection. */
const DOCUMENT_TIMEOUT_MS = 120_000;

export function createSupabaseTransport(
  client: SupabaseLike,
  options: SupabaseTransportOptions = {},
): Transport {
  const timeoutMs = options.timeoutMs ?? 15_000;
  const mediaTimeoutMs = options.mediaTimeoutMs ?? 60_000;

  /** One RPC; a call Postgres rolled back for a deadlock or serialization failure is sent once more. */
  async function call(fn: string, args: Record<string, unknown>): Promise<unknown> {
    try {
      return await callOnce(fn, args);
    } catch (error) {
      if (!isRolledBack(error)) throw error;
      return callOnce(fn, args);
    }
  }

  async function callOnce(fn: string, args: Record<string, unknown>): Promise<unknown> {
    const controller = new AbortController();
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Spec 0188, REQ-004: also when the request never starts (supabase-js waits for the session
    // first, the abort reaches only fetch). Its signal is aborted, so it is never sent later.
    const limit = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
        reject(new TransportError('transient', 'timeout', 0));
      }, timeoutMs);
    });
    try {
      const reply = await Promise.race([
        client.rpc(fn, args).abortSignal(controller.signal),
        limit,
      ]);
      if (timedOut) throw new TransportError('transient', 'timeout', 0);
      if (reply.error) throw classifyError(reply.status, reply.error);
      return reply.data;
    } catch (error) {
      if (error instanceof TransportError) throw error;
      throw new TransportError('transient', timedOut ? 'timeout' : 'network', 0);
    } finally {
      clearTimeout(timer);
    }
  }

  async function parsed<S extends z.ZodType>(
    schema: S,
    fn: string,
    args: Record<string, unknown>,
  ): Promise<z.infer<S>> {
    const result = schema.safeParse(await call(fn, args));
    if (!result.success) throw new TransportError('permanent', 'invalid_response');
    return result.data;
  }

  /** An edge function: errors are `{ error: code }` with an HTTP status (core ErrorReply). */
  async function invoke(
    name: string,
    body: unknown,
    waitMs = timeoutMs,
    signal?: AbortSignal,
  ): Promise<unknown> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new TransportError('transient', 'timeout', 0)), waitMs);
    });
    try {
      const reply = await Promise.race([
        client.functions.invoke(name, signal ? { body, signal } : { body }),
        timeout,
      ]);
      if (signal?.aborted) throw new TransportError('transient', 'aborted', 0);
      if (!reply.error) return reply.data;
      const status = reply.error.context?.status;
      if (status === undefined) throw new TransportError('transient', 'network', 0);
      const answer: unknown = await reply.error.context?.json?.().catch(() => undefined);
      const code =
        typeof answer === 'object' && answer !== null && 'error' in answer
          ? String(answer.error)
          : '';
      throw classifyError(status, { message: code });
    } catch (error) {
      if (error instanceof TransportError) throw error;
      throw new TransportError('transient', 'network', 0);
    } finally {
      clearTimeout(timer);
    }
  }

  /** An edge function whose answer must match the core contract (ai-contract.ts). */
  async function invokeParsed<S extends z.ZodType>(
    schema: S,
    name: string,
    body: unknown,
    waitMs?: number,
  ): Promise<z.infer<S>> {
    const result = schema.safeParse(await invoke(name, body, waitMs));
    if (!result.success) throw new TransportError('permanent', 'invalid_response');
    return result.data;
  }

  /**
   * A storage request in the photo bucket; its data, or the classified error. It gives up after
   * the media timeout or when the caller's signal aborts (sign-out), and the signal it hands the
   * request aborts then too, so a request that can be cancelled does not keep running.
   */
  async function media(
    request: (bucket: StorageBucketLike, signal: AbortSignal) => PromiseLike<StorageReply>,
    caller?: AbortSignal,
    bucketName = MEDIA_BUCKET,
    waitMs = mediaTimeoutMs,
  ): Promise<unknown> {
    if (caller?.aborted) throw new TransportError('transient', 'aborted', 0);
    const controller = new AbortController();
    let timedOut = false;
    const stopped = new Promise<never>((_, reject) => {
      controller.signal.addEventListener('abort', () =>
        reject(new TransportError('transient', timedOut ? 'timeout' : 'aborted', 0)),
      );
    });
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, waitMs);
    const cancel = () => controller.abort();
    caller?.addEventListener('abort', cancel);
    try {
      const reply = await Promise.race([
        request(client.storage.from(bucketName), controller.signal),
        stopped,
      ]);
      if (reply.error) throw classifyStorageError(reply.error);
      return reply.data;
    } catch (error) {
      if (error instanceof TransportError) throw error;
      throw new TransportError('transient', 'network', 0);
    } finally {
      clearTimeout(timer);
      caller?.removeEventListener('abort', cancel);
    }
  }

  async function nothing(fn: string, args: Record<string, unknown>): Promise<void> {
    await call(fn, args);
  }

  async function id(fn: string, args: Record<string, unknown>): Promise<string> {
    const data = await call(fn, args);
    if (typeof data !== 'string') throw new TransportError('permanent', 'invalid_response');
    return data;
  }

  return {
    applyChanges: (householdId, ops) =>
      parsed(ApplyChangesResultSchema, 'apply_changes', {
        p_household_id: householdId,
        p_ops: ops,
      }),
    saveRecipePage: (householdId, recipeId, seenUpdatedAt, ops) =>
      parsed(SavedRecipePageSchema, 'save_recipe_page', {
        p_household_id: householdId,
        p_recipe_id: recipeId,
        p_seen_updated_at: seenUpdatedAt ?? null,
        p_ops: ops,
      }),
    setItemChecked: (itemId, checked, seenCheckSeq, onList) =>
      parsed(CheckResultSchema, 'set_shopping_item_checked', {
        p_item_id: itemId,
        p_checked: checked,
        p_seen_check_seq: seenCheckSeq,
        p_on_list: onList ?? false,
      }),
    setItemNotAvailable: (itemId, value) =>
      parsed(NotAvailableResultSchema, 'set_shopping_item_not_available', {
        p_item_id: itemId,
        p_value: value,
      }),
    setPackingItemsPacked: (householdId, changes) =>
      parsed(PackResultSchema, 'set_packing_items_packed', {
        p_household_id: householdId,
        p_changes: changes,
      }),
    startShoppingRun: (householdId, runId) =>
      parsed(StartRunResultSchema, 'start_shopping_run', {
        p_household_id: householdId,
        p_run_id: runId,
      }),
    endShoppingRun: (householdId, runId) =>
      parsed(z.boolean(), 'end_shopping_run', { p_household_id: householdId, p_run_id: runId }),
    setItemLater: (itemId, runId, later) =>
      parsed(LaterResultSchema, 'set_shopping_item_later', {
        p_item_id: itemId,
        p_run_id: runId,
        p_later: later,
      }),
    saveWorkout: (householdId, workout, restore, baseEditedAt) =>
      parsed(WorkoutSaveResultSchema, 'save_workout', {
        p_household_id: householdId,
        p_workout: {
          ...workoutDocument(workout),
          // Spec 0223, Entscheidung 1: a key of the document; a database before it ignores it.
          ...(baseEditedAt === undefined ? {} : { base_edited_at: baseEditedAt }),
        },
        p_restore: restore,
      }),
    deletePlannedWorkout: (householdId, workoutId) =>
      parsed(z.enum(['deleted', 'kept']), 'delete_planned_workout', {
        p_household_id: householdId,
        p_id: workoutId,
      }),
    deleteWorkout: (householdId, workoutId, editedAt) =>
      parsed(z.literal('deleted'), 'delete_workout', {
        p_household_id: householdId,
        p_id: workoutId,
        p_edited_at: editedAt,
      }),
    addShoppingContributions: (householdId, entries) =>
      parsed(AddResultSchema, 'add_shopping_contributions', {
        p_household_id: householdId,
        p_entries: entries,
      }),
    assignArticleArea: (articleId, areaId) =>
      parsed(AssignAreaResultSchema, 'assign_article_area', {
        p_article_id: articleId,
        p_area_id: areaId,
      }),
    clearCheckedItems: (householdId) =>
      parsed(ClearedItemsSchema, 'clear_checked_items', { p_household_id: householdId }),
    clearShoppingList: (householdId) =>
      parsed(ClearedItemsSchema, 'clear_shopping_list', { p_household_id: householdId }),
    adjustItemCount: (itemId, delta) =>
      parsed(AdjustResultSchema, 'adjust_item_count', { p_item_id: itemId, p_delta: delta }),
    removeContributions: async (ids) => {
      const data = await call('remove_contributions', { p_ids: ids });
      if (typeof data !== 'number') throw new TransportError('permanent', 'invalid_response');
      return data;
    },
    setManualAmount: (itemId, amount) =>
      parsed(ManualAmountResultSchema, 'set_manual_amount', {
        p_item_id: itemId,
        p_count: amount.count ?? null,
        p_qty: amount.qty ?? null,
        p_unit: amount.unit ?? null,
      }),
    removeItemContributions: (itemId, ids) =>
      parsed(ClearedItemsSchema.nullable(), 'remove_item_contributions', {
        p_item_id: itemId,
        p_ids: ids,
      }),
    createStore: async (householdId, storeId, name, copyFrom) => {
      await call('create_store', {
        p_household_id: householdId,
        p_store_id: storeId,
        p_name: name,
        p_copy_from: copyFrom,
      });
    },
    restoreClearedItems: async (householdId, items) => {
      const data = await call('restore_cleared_items', {
        p_household_id: householdId,
        p_items: items,
      });
      if (typeof data !== 'number') throw new TransportError('permanent', 'invalid_response');
      return data;
    },
    deleteArticle: (articleId) =>
      parsed(DeletedArticleSchema, 'delete_article', { p_article_id: articleId }),
    mergeArticles: (sourceId, targetId) =>
      parsed(MergeArticlesResultSchema, 'merge_articles', {
        p_source_id: sourceId,
        p_target_id: targetId,
      }),
    mergeAreas: (sourceId, targetId) =>
      parsed(MergeAreasResultSchema, 'merge_areas', {
        p_source_id: sourceId,
        p_target_id: targetId,
      }),
    deleteRecipe: (recipeId, today, withList) =>
      parsed(DeletedRecipeSchema, 'delete_recipe', {
        recipe_id: recipeId,
        today,
        ...(withList ? { with_list: true } : {}),
      }),
    restoreRecipe: (recipeId) =>
      parsed(RestoredRecipeSchema, 'restore_recipe', { recipe_id: recipeId }),
    setRecipeVideoPoster: (householdId, recipeId, path, poster) =>
      parsed(z.boolean(), 'set_recipe_video_poster', {
        p_household_id: householdId,
        p_recipe_id: recipeId,
        p_path: path,
        p_poster: poster,
      }),
    removeRecipeVideo: (householdId, recipeId, path) =>
      parsed(RemovedRecipeVideoSchema, 'remove_recipe_video', {
        p_household_id: householdId,
        p_recipe_id: recipeId,
        p_path: path,
      }),
    setVisitRating: (entryId, stars, target, comment) =>
      comment === undefined || stars === null
        ? nothing('set_visit_rating', {
            entry_id: entryId,
            stars,
            kind: target.kind,
            target_id: target.id,
          })
        : nothing('rate_visit_with_comment', {
            entry_id: entryId,
            stars,
            kind: target.kind,
            target_id: target.id,
            comment,
          }),
    setVisitComment: (entryId, comment) =>
      nothing('set_visit_comment', { entry_id: entryId, comment }),
    attachEntryFile: (householdId, entryId, id, name) =>
      nothing('attach_entry_file', { household_id: householdId, entry_id: entryId, id, name }),
    removeEntryFile: (householdId, id) =>
      parsed(z.boolean(), 'remove_entry_file', { household_id: householdId, id }),
    setTripRating: (tripId, stars, comment) =>
      nothing('set_trip_rating', { trip_id: tripId, stars, comment }),
    setSavedPromptPin: (promptId, pinned) =>
      nothing('set_saved_prompt_pin', { prompt_id: promptId, pinned }),
    rateOccurrence: (householdId, ops, entryId, stars, target, comment) =>
      comment === undefined
        ? nothing('rate_occurrence', {
            p_household_id: householdId,
            p_ops: ops,
            p_entry_id: entryId,
            p_stars: stars,
            p_kind: target.kind,
            p_target_id: target.id,
          })
        : nothing('rate_occurrence_with_comment', {
            p_household_id: householdId,
            p_ops: ops,
            p_entry_id: entryId,
            p_stars: stars,
            p_kind: target.kind,
            p_target_id: target.id,
            p_comment: comment,
          }),
    clearSelection: (householdId) =>
      parsed(z.number().int().min(0), 'clear_selection', { p_household_id: householdId }),
    addRecipePhoto: (householdId, recipeId, path) =>
      parsed(z.boolean(), 'add_recipe_photo', {
        p_household_id: householdId,
        p_recipe_id: recipeId,
        p_path: path,
      }),
    removeRecipePhoto: (householdId, recipeId, path) =>
      parsed(z.boolean(), 'remove_recipe_photo', {
        p_household_id: householdId,
        p_recipe_id: recipeId,
        p_path: path,
      }),
    setRecipeCover: (householdId, recipeId, path) =>
      parsed(z.boolean(), 'set_recipe_cover', {
        p_household_id: householdId,
        p_recipe_id: recipeId,
        p_path: path,
      }),
    deleteRestaurant: (restaurantId, today) =>
      parsed(DeletedPlaceSchema, 'delete_restaurant', { restaurant_id: restaurantId, today }),
    restoreRestaurant: (restaurantId) =>
      parsed(RestoredRecipeSchema, 'restore_restaurant', { restaurant_id: restaurantId }),
    deleteActivity: (activityId, today) =>
      parsed(DeletedPlaceSchema, 'delete_activity', { activity_id: activityId, today }),
    restoreActivity: (activityId) =>
      parsed(RestoredRecipeSchema, 'restore_activity', { activity_id: activityId }),
    deleteChore: (choreId) => nothing('delete_chore', { chore_id: choreId }),
    restoreChore: (choreId) => parsed(RestoredRecipeSchema, 'restore_chore', { chore_id: choreId }),
    setRecipeFavorite: (recipeId, favorite) =>
      nothing('set_recipe_favorite', { recipe_id: recipeId, favorite }),
    setRecipeRating: (recipeId, stars) =>
      nothing('set_recipe_rating', { recipe_id: recipeId, stars }),
    setRestaurantFavorite: (restaurantId, favorite) =>
      nothing('set_restaurant_favorite', { restaurant_id: restaurantId, favorite }),
    setRestaurantRating: (restaurantId, stars) =>
      nothing('set_restaurant_rating', { restaurant_id: restaurantId, stars }),
    setActivityFavorite: (activityId, favorite) =>
      nothing('set_activity_favorite', { activity_id: activityId, favorite }),
    setActivityRating: (activityId, stars) =>
      nothing('set_activity_rating', { activity_id: activityId, stars }),
    setFeedbackVote: (feedbackId, voted) =>
      nothing('set_feedback_vote', { feedback_id: feedbackId, voted }),
    createHousehold: (name, starter) => id('create_household', { name, starter }),
    inviteMember: (householdId, email) => id('invite_member', { household_id: householdId, email }),
    acceptInvitation: (invitationId) => id('accept_invitation', { invitation_id: invitationId }),
    declineInvitation: (invitationId) =>
      nothing('decline_invitation', { invitation_id: invitationId }),
    removeMember: (householdId, profileId) =>
      nothing('remove_member', { household_id: householdId, profile_id: profileId }),
    withdrawInvitation: (invitationId) =>
      nothing('withdraw_invitation', { invitation_id: invitationId }),
    updateProfile: (profile) =>
      nothing('update_profile', {
        name: profile.name,
        color: profile.color,
        diet_preference: profile.dietPreference,
        dislikes: [...profile.dislikes],
      }),
    setSportColor: (householdId, color) =>
      nothing('set_sport_color', { p_household_id: householdId, p_color: color }),
    setEquipmentPhotos: (householdId, equipmentId, imagePath, sourcePhotoPath) =>
      parsed(EquipmentPhotoPathsSchema, 'set_equipment_photos', {
        p_household_id: householdId,
        p_equipment_id: equipmentId,
        p_image_path: imagePath,
        p_source_photo_path: sourcePhotoPath,
      }),
    addWorkoutCapturePhotos: (householdId, workoutId, paths) =>
      parsed(z.array(z.string()), 'add_workout_capture_photos', {
        p_household_id: householdId,
        p_workout_id: workoutId,
        p_paths: [...paths],
      }),
    beginHouseholdDeletion: (householdId) =>
      parsed(z.array(z.string()), 'begin_household_deletion', { household_id: householdId }),
    deleteHousehold: (householdId) => nothing('delete_household', { household_id: householdId }),
    deleteAccount: (expectedProfileId) =>
      nothing('delete_account', { expected_profile_id: expectedProfileId }),
    acknowledgeNotices: (householdId, keys) =>
      nothing('acknowledge_notices', { household_id: householdId, keys: [...keys] }),
    setAppView: (view) => nothing('set_app_view', { view }),
    resolveMapsLink: (url) =>
      invokeParsed(ResolveMapsLinkReplySchema, 'resolve-maps-link', { url }),
    fetchImage: async (request) => {
      // supabase-js answers application/octet-stream as a Blob.
      const data = await invoke('fetch-image', request);
      if (!(data instanceof Blob)) throw new TransportError('permanent', 'invalid_response');
      return data;
    },
    askAssistant: (request) => invokeParsed(AssistantReplySchema, 'ai-assistant', request),
    aiSearch: (request) => invokeParsed(AiSearchResultSchema, 'ai-search', request),
    aiRecipeDraft: (request) =>
      invokeParsed(RecipeDraftReplySchema, 'ai-recipe-draft', request, AI_DRAFT_TIMEOUT_MS),
    aiImage: (request) =>
      invokeParsed(AiImageReplySchema, 'ai-image', request, AI_IMAGE_TIMEOUT_MS),
    aiEquipment: (request) =>
      invokeParsed(
        EquipmentRecognitionReplySchema,
        'ai-equipment',
        request,
        AI_EQUIPMENT_TIMEOUT_MS,
      ),
    aiWorkoutCapture: (request) =>
      invokeParsed(
        WorkoutCaptureReplySchema,
        'ai-workout-capture',
        request,
        AI_WORKOUT_CAPTURE_TIMEOUT_MS,
      ),
    webSearch: (request) =>
      invokeParsed(WebSearchReplySchema, 'web-search', request, WEB_SEARCH_TIMEOUT_MS),
    searchIndex: (request) =>
      invokeParsed(SearchIndexReplySchema, 'search-embeddings', request, SEARCH_INDEX_TIMEOUT_MS),
    placePreview: (request) =>
      invokeParsed(PlacePreviewReplySchema, 'web-search', request, PLACE_PREVIEW_TIMEOUT_MS),
    // Spec 0066 (decision 12): supabase-js hands a text/event-stream answer over as the Response.
    agentSend: async (request, signal) => {
      const data = await invoke('ai-agent', request, AGENT_START_TIMEOUT_MS, signal);
      if (data instanceof Response && data.body) return data.body;
      throw new TransportError('permanent', 'invalid_response');
    },
    agentLoad: (householdId, chatId, before) =>
      invokeParsed(
        AgentLoadReplySchema,
        'ai-agent',
        {
          action: 'load',
          householdId,
          chatId,
          blocks: true,
          handover: true,
          page: before ? { before } : {},
          full: true,
          edits: true,
          drafts: true,
          forms: true,
          collections: true,
          variants: true,
          surveys: true,
        },
        AGENT_LOAD_TIMEOUT_MS,
      ),
    agentDelete: async (householdId, chatId) =>
      (
        await invokeParsed(
          AgentDeleteReplySchema,
          'ai-agent',
          chatId ? { action: 'delete', householdId, chatId } : { action: 'purge', householdId },
          AGENT_DELETE_TIMEOUT_MS,
        )
      ).deleted,
    agentStatus: async (householdId, chatId) =>
      (
        await invokeParsed(
          AgentStatusReplySchema,
          'ai-agent',
          { action: 'status', householdId, chatId },
          AGENT_LOAD_TIMEOUT_MS,
        )
      ).answering,
    agentStop: async (householdId, chatId, answerId) =>
      (
        await invokeParsed(
          AgentStopReplySchema,
          'ai-agent',
          { action: 'stop', householdId, chatId, answerId },
          AGENT_LOAD_TIMEOUT_MS,
        )
      ).stopped,
    agentHandover: async (householdId, chatId) =>
      (
        await invokeParsed(
          AgentHandoverReplySchema,
          'ai-agent',
          { action: 'handover', householdId, chatId },
          AGENT_HANDOVER_TIMEOUT_MS,
        )
      ).chatId,
    agentHandoverEdit: async (householdId, chatId, texts) =>
      (
        await invokeParsed(
          AgentHandoverEditReplySchema,
          'ai-agent',
          { action: 'edit_handover', householdId, chatId, ...texts },
          AGENT_LOAD_TIMEOUT_MS,
        )
      ).handover,
    fetchVideo: (request) =>
      invokeParsed(FetchVideoReplySchema, 'fetch-video', request, FETCH_VIDEO_TIMEOUT_MS),
    uploadMedia: async (path, photo) => {
      let sent: PromiseLike<StorageReply> | undefined;
      try {
        // cacheControl '0' (max-age=0): no browser or CDN keeps a copy of the photo, so nothing
        // of it stays on a device after sign-out except the photo store that is cleared then.
        await media((bucket) => {
          sent = bucket.upload(path, photo, {
            contentType: 'image/jpeg',
            upsert: false,
            cacheControl: '0',
          });
          return sent;
        });
      } catch (error) {
        // The upload cannot be cancelled (storage-js): if it still lands after the timeout, the
        // caller has given up on it and no row will name it, so the file is removed again.
        if (error instanceof TransportError && error.code === 'timeout' && sent) {
          Promise.resolve(sent).then(
            (reply) => {
              if (!reply.error) void media((bucket) => bucket.remove([path])).catch(() => {});
            },
            () => {},
          );
        }
        throw error;
      }
    },
    downloadMedia: async (path, signal) => {
      // no-store: the photo never enters the browser's HTTP cache, which sign-out cannot clear.
      const data = await media(
        (bucket, stop) => bucket.download(path, {}, { cache: 'no-store', signal: stop }),
        signal,
      );
      if (!(data instanceof Blob)) throw new TransportError('permanent', 'invalid_response');
      return data;
    },
    removeMedia: async (paths) => {
      await media((bucket) => bucket.remove([...paths]));
    },
    downloadVideo: async (path, signal) => {
      // no-store: like the photos, nothing of the video stays in the browser's HTTP cache.
      const data = await media(
        (bucket, stop) => bucket.download(path, {}, { cache: 'no-store', signal: stop }),
        signal,
        VIDEO_BUCKET,
        VIDEO_DOWNLOAD_TIMEOUT_MS,
      );
      if (!(data instanceof Blob)) throw new TransportError('permanent', 'invalid_response');
      return data;
    },
    removeVideos: async (paths) => {
      await media((bucket) => bucket.remove([...paths]), undefined, VIDEO_BUCKET);
    },
    uploadDocument: async (path, pdf) => {
      // An upload that lands after the timeout stays: trying again finds it (already_exists), else
      // the nightly sweep takes it.
      await media(
        (bucket) =>
          bucket.upload(path, pdf, {
            contentType: 'application/pdf',
            upsert: false,
            cacheControl: '0',
          }),
        undefined,
        DOCUMENT_BUCKET,
        DOCUMENT_TIMEOUT_MS,
      );
    },
    downloadDocument: async (path, signal) => {
      // no-store: like the photos, nothing of the PDF stays in the browser's HTTP cache.
      const data = await media(
        (bucket, stop) => bucket.download(path, {}, { cache: 'no-store', signal: stop }),
        signal,
        DOCUMENT_BUCKET,
        DOCUMENT_TIMEOUT_MS,
      );
      if (!(data instanceof Blob)) throw new TransportError('permanent', 'invalid_response');
      return data;
    },
    removeDocuments: async (paths) => {
      await media((bucket) => bucket.remove([...paths]), undefined, DOCUMENT_BUCKET);
    },
    syncPull: async (request): Promise<PullResult> => {
      const raw = await parsed(RawPullResultSchema, 'sync_pull', { p_request: request });
      try {
        return withCompositeIds(raw);
      } catch {
        throw new TransportError('permanent', 'invalid_response');
      }
    },
    subscribe: (householdId, onSignal) => {
      const channel = client
        .channel(`household:${householdId}`, { config: { private: true } })
        .on('broadcast', { event: 'changed' }, () => onSignal());
      // Private channels authorise with the session's access token (RLS on realtime.messages).
      // Spec 0155, REQ-010: once subscribed (also after a reconnect) one catch-up signal, so a
      // change between loading and subscribing is not missed until the next interval.
      void client.realtime.setAuth().then(() =>
        channel.subscribe((status) => {
          if (status === 'SUBSCRIBED') onSignal();
        }),
      );
      return () => {
        void client.removeChannel(channel);
      };
    },
  };
}
