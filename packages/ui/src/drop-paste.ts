export interface DropAndPaste {
  onFiles: (files: File[]) => void;
  /**
   * Dropped or pasted text: `image` is the address of an image dragged out of a web page, `drop`
   * any other dropped link or text; true when it was taken instead of being typed.
   */
  onText?: (text: string, from: 'drop' | 'image' | 'paste') => boolean;
}

/** Natively there is nothing to drop or paste into the chat (the app ships as a PWA). */
export function useDropAndPaste(_enabled: boolean, _handlers: DropAndPaste): boolean {
  return false;
}
