import { Platform } from 'react-native';

/** What the question needs of the page: Safari's `navigator.standalone` and `matchMedia`. */
interface InstallView {
  navigator: { standalone?: boolean };
  matchMedia?: (query: string) => { matches: boolean };
}

const page = (): InstallView | undefined =>
  Platform.OS === 'web' && typeof window !== 'undefined'
    ? (globalThis as unknown as InstallView)
    : undefined;

/**
 * The app started from the home screen, not a browser tab (spec 0198, C11-06): Safari's own
 * `navigator.standalone` on iPhone and iPad, or the manifest's display mode (Android, desktop and
 * iOS alike). The one answer in the app; `packages/ui` asks only the iOS half (`installedApp`).
 */
export function installedWebApp(view: InstallView | undefined = page()): boolean {
  if (!view) return false;
  return (
    view.navigator.standalone === true ||
    view.matchMedia?.('(display-mode: standalone)').matches === true
  );
}
