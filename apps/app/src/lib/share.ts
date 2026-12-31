import { shareLink, type ShareTarget } from '@housekeeping/core';
import { toast } from '@housekeeping/ui';
import { Platform } from 'react-native';

import { copyText } from './clipboard';

// "Teilen" (spec 0047, REQ-001; before spec 0042, REQ-004): only the address of the page in the
// app goes to the share menu of the device; without a menu it is copied: "Link kopiert".

interface WebShare {
  share?: (data: { url?: string; title?: string; text?: string }) => Promise<void>;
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

/**
 * "Mit Freunden teilen" (spec 0162, REQ-010): a text about a place to the share menu of the
 * device; without a menu it is copied: "Text kopiert" (AC-026). Cancelling shows nothing.
 */
export async function shareText(data: { title: string; text: string }): Promise<void> {
  const navigator = webShare();
  if (typeof navigator?.share === 'function') {
    try {
      await navigator.share(data);
      return;
    } catch (error) {
      if ((error as { name?: string } | undefined)?.name === 'AbortError') return;
    }
  }
  toast.show({
    message: (await copyText(data.text)) ? 'Text kopiert' : 'Teilen hat nicht geklappt.',
  });
}

interface WebFileShare {
  canShare?: (data: { files?: File[] }) => boolean;
  share?: (data: { files?: File[]; title?: string }) => Promise<void>;
}

/** What became of sharing a file (spec 0164, REQ-006). */
export type FileShareResult = 'shared' | 'cancelled' | 'unsupported' | 'refused';

/** Whether the device has a share menu that takes this file. */
export function canShareFile(file: File): boolean {
  if (Platform.OS !== 'web') return false;
  const navigator = (globalThis as { navigator?: WebFileShare }).navigator;
  return typeof navigator?.share === 'function' && navigator.canShare?.({ files: [file] }) === true;
}

/**
 * A file to the share menu of the device (spec 0164, REQ-006). `unsupported` where the device
 * cannot share files (most desktops); `refused` when the browser refuses because the tap is too
 * long ago (NotAllowedError) — a new tap can try again.
 */
export async function shareFile(file: File, title: string): Promise<FileShareResult> {
  if (!canShareFile(file)) return 'unsupported';
  try {
    await (globalThis as { navigator?: WebFileShare }).navigator?.share?.({ files: [file], title });
    return 'shared';
  } catch (error) {
    const name = (error as { name?: string } | undefined)?.name;
    if (name === 'AbortError') return 'cancelled';
    if (name === 'NotAllowedError') return 'refused';
    return 'unsupported';
  }
}
