// Files and links dropped onto or pasted into the page (spec 0069, REQ-013): every file of a drop
// or a paste (photos and documents), and the link of an image dragged out of a web page or a
// pasted image address, which the caller may take instead of the text field.
import { useEffect, useRef, useState } from 'react';

import type { DropAndPaste } from './drop-paste';

const typesOf = (data: DataTransfer | null | undefined) => Array.from(data?.types ?? []);

/** Every file of a drop or a paste, from `files` or else from the items. */
function filesOf(data: DataTransfer | null | undefined): File[] {
  if (!data) return [];
  const files = Array.from(data.files ?? []);
  if (files.length > 0) return files;
  return Array.from(data.items ?? []).flatMap((item) => {
    const file = item.kind === 'file' ? item.getAsFile() : null;
    return file ? [file] : [];
  });
}

/** The link of a drop (an image from a web page) or the text of a paste. */
function textOf(data: DataTransfer | null | undefined, kind: 'drop' | 'paste'): string {
  if (!data) return '';
  const link = kind === 'drop' ? data.getData('text/uri-list').split('\n')[0]?.trim() : '';
  return link || data.getData('text/plain').trim();
}

/**
 * Whether `address` is the image that was dragged itself: the browser hands it over as nothing but
 * that `<img>`. A link (with or without a picture in it) is not; loading it could use it up.
 */
function isDraggedImage(data: DataTransfer | null, address: string): boolean {
  const html = data?.getData('text/html');
  if (!html) return false;
  // Parsed only: such a document neither runs scripts nor loads anything.
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  const images = body.querySelectorAll('img');
  return (
    images.length === 1 &&
    body.querySelector('a') === null &&
    body.textContent?.trim() === '' &&
    images[0]?.getAttribute('src') === address
  );
}

/**
 * Takes dropped and pasted files and links while `enabled`; true while something is dragged over
 * the page.
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function useDropAndPaste(enabled: boolean, handlers: DropAndPaste): boolean {
  const [dragging, setDragging] = useState(false);
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  }, [handlers]);

  useEffect(() => {
    if (!enabled || typeof document === 'undefined') return undefined;
    const carries = (data: DataTransfer | null) =>
      typesOf(data).some((type) => type === 'Files' || type === 'text/uri-list');
    const over = (event: DragEvent) => {
      if (!carries(event.dataTransfer)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      setDragging(true);
    };
    // Leaving a child fires dragleave too; only leaving the page has no element to go to.
    const leave = (event: DragEvent) => {
      if (event.relatedTarget === null || event.relatedTarget === undefined) setDragging(false);
    };
    const drop = (event: DragEvent) => {
      setDragging(false);
      const files = filesOf(event.dataTransfer);
      if (files.length > 0) {
        event.preventDefault();
        latest.current.onFiles(files);
        return;
      }
      const text = textOf(event.dataTransfer, 'drop');
      const from = isDraggedImage(event.dataTransfer, text) ? 'image' : 'drop';
      if (text && latest.current.onText?.(text, from)) event.preventDefault();
    };
    const paste = (event: ClipboardEvent) => {
      const files = filesOf(event.clipboardData);
      if (files.length > 0) {
        event.preventDefault();
        latest.current.onFiles(files);
        return;
      }
      const text = textOf(event.clipboardData, 'paste');
      if (text && latest.current.onText?.(text, 'paste')) event.preventDefault();
    };
    document.addEventListener('dragenter', over);
    document.addEventListener('dragover', over);
    document.addEventListener('dragleave', leave);
    document.addEventListener('drop', drop);
    document.addEventListener('paste', paste);
    return () => {
      document.removeEventListener('dragenter', over);
      document.removeEventListener('dragover', over);
      document.removeEventListener('dragleave', leave);
      document.removeEventListener('drop', drop);
      document.removeEventListener('paste', paste);
      setDragging(false);
    };
  }, [enabled]);

  return dragging;
}
