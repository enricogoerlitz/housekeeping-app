import { Platform } from 'react-native';

// The clipboard of the web app (spec 0042, REQ-004): copying a shared text where the device has
// no share menu. Reading it ("Einfügen" in the place field) is gone (spec 0042, decision 14).
// The native apps are parked (PWA only).

interface WebClipboard {
  writeText?: (text: string) => Promise<void>;
  write?: (items: ClipboardItem[]) => Promise<void>;
}

function webClipboard(): WebClipboard | undefined {
  if (Platform.OS !== 'web') return undefined;
  return (globalThis as { navigator?: { clipboard?: WebClipboard } }).navigator?.clipboard;
}

/**
 * Copies a text; false when the browser refused. One that has to be loaded first goes as a promise:
 * Safari only lets a tap write, so the write must start in it.
 */
export async function copyText(text: string | Promise<string>): Promise<boolean> {
  const clipboard = webClipboard();
  try {
    if (typeof text !== 'string') {
      const blob = text.then((loaded) => new Blob([loaded], { type: 'text/plain' }));
      if (!clipboard?.write) return false;
      await clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      return true;
    }
    if (!clipboard?.writeText) return false;
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
