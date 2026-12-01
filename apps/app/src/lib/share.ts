import { shareLink, type ShareTarget } from '@housekeeping/core';
import { toast } from '@housekeeping/ui';
import { Platform } from 'react-native';

import { copyText } from './clipboard';

// "Teilen" (spec 0047, REQ-001; before spec 0042, REQ-004): only the address of the page in the
// app goes to the share menu of the device; without a menu it is copied: "Link kopiert".

interface WebShare {
  share?: (data: { url: string }) => Promise<void>;
}

function webShare(): WebShare | undefined {
  if (Platform.OS !== 'web') return undefined;
  return (globalThis as { navigator?: WebShare }).navigator;
}

function appOrigin(): string | undefined {
  if (Platform.OS !== 'web') return undefined;
  return (globalThis as { location?: { origin?: string } }).location?.origin;
}

/**
 * Shares in the tap (the browser asks for it right inside the press). Cancelling the menu does
 * nothing; without a menu or when the browser refuses, the link is copied (AC-003, AC-004).
 */
export async function shareTarget(target: ShareTarget): Promise<void> {
  const url = shareLink(appOrigin(), target);
  if (!url) {
    toast.show({ message: 'Teilen hat nicht geklappt.' });
    return;
  }
  const navigator = webShare();
  if (typeof navigator?.share === 'function') {
    try {
      await navigator.share({ url });
      return;
    } catch (error) {
      if ((error as { name?: string } | undefined)?.name === 'AbortError') return;
    }
  }
  toast.show({ message: (await copyText(url)) ? 'Link kopiert' : 'Teilen hat nicht geklappt.' });
}

interface WebTextShare {
  share?: (data: { title?: string; text?: string }) => Promise<void>;
}

/** Saves a text as a file through a link (a browser without a share menu, e.g. on a desktop). */
function download(text: string, fileName: string): boolean {
  const doc = (globalThis as { document?: Document }).document;
  if (Platform.OS !== 'web' || !doc || typeof URL.createObjectURL !== 'function') return false;
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  const link = doc.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/**
 * Spec 0069, REQ-007: a text into the device's share menu (iOS refuses a `.md` file there); without
 * a menu it is saved as a `.md` file. Stays on the device (decision 3).
 */
export async function shareText(title: string, text: string, fileName: string): Promise<void> {
  const navigator = (globalThis as { navigator?: WebTextShare }).navigator;
  if (Platform.OS === 'web' && typeof navigator?.share === 'function') {
    try {
      await navigator.share({ title, text });
      return;
    } catch (error) {
      if ((error as { name?: string } | undefined)?.name === 'AbortError') return;
    }
  }
  toast.show({
    message: download(text, fileName) ? 'Als Datei gespeichert' : 'Teilen hat nicht geklappt.',
  });
}
