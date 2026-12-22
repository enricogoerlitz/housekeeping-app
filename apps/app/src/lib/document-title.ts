import { usePathname } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { documentTitle } from './document-title-path';
import { useShownView } from './url-state';

/**
 * Web: sets the tab's title to the page (WCAG 2.4.2, Spec 0194, REQ-013, Y11-11) whenever the
 * path or the view (`?ansicht=…`) changes.
 */
export function useDocumentTitle(): void {
  const pathname = usePathname();
  const view = useShownView();
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.title = documentTitle(pathname, view ? `?ansicht=${view}` : '');
  }, [pathname, view]);
}
