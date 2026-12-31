// Data interface of the app. Screens import hooks and commands from here and nothing else from
// this package. The data is the local cache of Supabase, kept current by the delta sync
// (spec 0003); it exists once `startBackend` ran for the signed-in user.
// First: core sets Zod jitless before any schema exists (spec 0148, REQ-012).
import '@housekeeping/core';

export * from './queries';
export * from './commands-household';
export * from './commands-trips';
export * from './commands-articles';
export * from './commands-stores';
export * from './commands-recipes';
export * from './commands-collections';
export * from './commands-recipe-page';
export * from './commands-plan';
export * from './commands-shopping';
export * from './commands-shopping-run';
export * from './commands-chores';
export * from './commands-restaurants';
export * from './commands-activities';
export * from './commands-activity-series';
export * from './commands-visits';
export * from './commands-comments';
export * from './selection';
export * from './saved-prompts';
export * from './commands-recurring';
export * from './commands-places';
export * from './commands-packing';
export * from './commands-training';
export * from './commands-training-termin';
export * from './commands-together';
export * from './commands-plan-days';
export * from './commands-track';
export * from './commands-workouts';
export * from './commands-notices';
export * from './commands-view';
export * from './assistant';
export * from './ai';
export * from './ai-agent';
export * from './agent-handover';
export * from './agent-actions';
export {
  loadSearchIndex,
  resetSearchIndex,
  updateSearchIndex,
  useSearchIndex,
} from './search-index';
export { photoSource, useRecipeImage } from './photos';
export {
  loadPhoto,
  PHOTO_UPLOAD_FAILED_MESSAGE,
  preparePhoto,
  removeActivityPhoto,
  removeRecipePhoto,
  removeRestaurantPhoto,
  setActivityPhoto,
  setRecipePhoto,
  setRestaurantPhoto,
  usePhoto,
  type PhotoSize,
} from './photos-remote';
export { checkImageFile, loadPhotoFromAddress } from './photo-sources';
export { addRecipePhoto, makeRecipeCover, removeRecipeExtraPhoto } from './recipe-photos';
export * from './entry-files';
export {
  loadRecipeVideo,
  removeRecipeVideo,
  saveRecipeVideo,
  saveVideoPoster,
  VIDEO_LOAD_FAILED_MESSAGE,
  VIDEO_SAVE_FAILED_MESSAGE,
} from './recipe-video';
export { commitHeld, NotSavedError, OfflineError, snapshot } from './store';
export { useAddressedObject, type AddressedKind } from './addressed';
export { useAppVersionState } from './app-version';
export {
  deviceSession,
  onWriteRejected,
  workoutDeletedElsewhere,
  syncNow,
  unsentStoreChangeCount,
  useSyncState,
  WRITE_REJECTED_MESSAGE,
} from './backend';
export { TransportError } from './transport';
export { currentAccountDeletionPlan } from './account-deletion';
export {
  deleteAccount,
  readAuthConfig,
  signInWithGoogle,
  signInWithTestAccount,
  signOut,
  startAuth,
  useAuth,
} from './auth';
export { TEST_ACCOUNTS, type TestAccountKey } from './dev-accounts';
export {
  useHouseholdInvitations,
  useHouseholdOwnerId,
  useMyInvitations,
  useOwnSportColor,
  useSportColors,
} from './households';
export * from './commands-sport-catalog';
export * from './commands-body';
export * from './commands-goals';
export * from './commands-templates';
export * from './commands-circuits';
export { starterCatalogEntries } from './starter/entries';
export * from './ai-recipes';
export * from './capture';
export * from './equipment-photos';
export * from './web-search';
