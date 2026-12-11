import { isMapsLink } from '@housekeeping/core';
import { openByLink, openExternalLink } from '@housekeeping/ui';

import { installedIosApp, openMaps, webWindow } from './open-route';

/**
 * Opens a web page (a recipe's link, a restaurant's or an activity's website): in the installed
 * iPhone web app through a tapped link, so no empty window with ✕ stays behind (spec 0034,
 * REQ-011, like "Route" in spec 0029); everywhere else in a new tab as before. A map link opens the
 * map app there (spec 0069, REQ-014).
 */
export function openLink(url: string): void {
  if (isMapsLink(url)) {
    openMaps(url);
    return;
  }
  const view = webWindow();
  if (!view || !installedIosApp(view) || typeof document === 'undefined') {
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
  const installed =
    view?.navigator.standalone === true ||
    view?.matchMedia?.('(display-mode: standalone)').matches === true;
  if (view && !installed) view.location.href = url;
  else openLink(url);
}
