// The browser's picker for one image (spec 0033, REQ-008, decision 5). The file input stays in
// the document until the picker reports back: an input that hangs nowhere can be collected, and
// iOS then drops the chosen photo, so the first try came back empty.

import type { PickImageOptions } from './pick-image-options';

let pending: HTMLInputElement | null = null;

/**
 * Opens the picker (on phones also the camera). Call it synchronously inside the press handler:
 * browsers open the picker only for a direct user action. Cancelling only calls `onClose`.
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function pickImageFile(onFile: (file: File) => void, options: PickImageOptions = {}): void {
  openPicker(false, ([file]) => file && onFile(file), options);
}

/**
 * The same for several files at once, in the order the picker gives them (spec 0075, REQ-014).
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function pickImageFiles(
  onFiles: (files: File[]) => void,
  options: PickImageOptions = {},
): void {
  openPicker(true, (files) => files.length > 0 && onFiles(files), options);
}

function openPicker(
  multiple: boolean,
  onFiles: (files: File[]) => void,
  options: PickImageOptions,
): void {
  if (typeof document === 'undefined') return;
  pending?.remove();
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = multiple;
  input.accept = options.accept ?? 'image/*';
  // "Foto aufnehmen" (spec 0039, AC-009): phones open the rear camera directly.
  if (options.camera) input.setAttribute('capture', 'environment');
  input.setAttribute('aria-hidden', 'true');
  input.tabIndex = -1;
  input.style.position = 'fixed';
  input.style.left = '-9999px';
  input.style.opacity = '0';
  input.style.pointerEvents = 'none';
  const done = () => {
    input.remove();
    if (pending === input) pending = null;
    options.onClose?.();
  };
  input.addEventListener('change', () => {
    const files = [...(input.files ?? [])];
    done();
    onFiles(files);
  });
  input.addEventListener('cancel', done);
  document.body.append(input);
  pending = input;
  input.click();
}
