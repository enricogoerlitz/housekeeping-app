import { isInstalledIosApp } from '@housekeeping/core';
import { openByLink, openExternalLink } from '@housekeeping/ui';
import { Platform } from 'react-native';

import { installedWebApp } from './installed-web-app';

interface WebWindow {
  navigator: { userAgent: string; maxTouchPoints?: number; standalone?: boolean };
  matchMedia?: (query: string) => { matches: boolean };
  location: { href: string };
}

function webWindow(): WebWindow | undefined {
  if (Platform.OS !== 'web') return undefined;
  return globalThis as unknown as WebWindow;
}

/**
 * Opens a web page (a recipe's link, a website, a place or a route in the maps): in the installed
 * iPhone web app through a tapped link, so no empty window with ✕ stays behind (spec 0034,
 * REQ-011); everywhere else in a new tab. iOS hands a map link to the map app where it is installed.
 * Never by an app's scheme (`maps:`): that navigates the app's own window, and closing the window
 * the button stood in (a step back in the history, spec 0190) cancels it (spec 0237, REQ-001).
 */
export function openLink(url: string): void {
  const view = webWindow();
  const installedIosApp =
    view !== undefined &&
    isInstalledIosApp({
      userAgent: view.navigator.userAgent,
      maxTouchPoints: view.navigator.maxTouchPoints ?? 0,
      standalone: installedWebApp(view),
    });
  if (!installedIosApp || typeof document === 'undefined') {
    openExternalLink(url);
    return;
  }
  const anchor = document.createElement('a');
  anchor.style.display = 'none';
  openByLink(url, {
    create: () => anchor,
    append: () => document.body.appendChild(anchor),
    remove: () => anchor.remove(),
  });
}

/**
 * Opens the other app, Zuhause or Sport (spec 0156, REQ-006, R-25): in the browser in the same tab,
 * so switching back and forth does not pile up tabs and the browser's Back leads back. In the
 * installed web app as `openLink`: the other address is outside its scope.
 */
export function openOtherApp(url: string): void {
  const view = webWindow();
  if (view && !installedWebApp(view)) view.location.href = url;
  else openLink(url);
}
