import { useRouter, type Href } from 'expo-router';

import { manageHref } from '@/lib/url-state';

/**
 * Opens a page under "Verwalten". Each lives in its own tab that the tab bar does not show, so
 * no tab is highlighted and "Zurück" returns to the page it was opened from (AC-054). A section's
 * start page ("KI-Agent") opens as last left, with its chat (spec 0190, REQ-005).
 */
export function useOpenManageEntry(): (href: Href) => void {
  const router = useRouter();
  return (href) => router.navigate(typeof href === 'string' ? (manageHref(href) as Href) : href);
}
