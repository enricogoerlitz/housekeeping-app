import { Platform } from 'react-native';

// A file made on the device goes to the browser as a download: a blob: link, so the CSP needs no
// change (spec 0059, Decision 9; spec 0164).

export const CAN_DOWNLOAD = Platform.OS === 'web' && typeof document !== 'undefined';
/** The browser needs the address a moment after the click before it may go. */
const REVOKE_AFTER_MS = 10_000;

/** Hands the file to the browser; false where that is not possible. */
export function downloadBlob(blob: Blob, fileName: string): boolean {
  if (!CAN_DOWNLOAD) return false;
  try {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
    return true;
  } catch {
    return false;
  }
}
