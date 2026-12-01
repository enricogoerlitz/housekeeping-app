export interface DropAndPaste {
  onFiles: (files: File[]) => void;
  /**
   * Dropped or pasted text (a link; a drop is an image dragged out of a web page); true when it
   * was taken instead of being typed.
   */
  onText?: (text: string, from: 'drop' | 'paste') => boolean;
}

/** Natively there is nothing to drop or paste into the chat (the app ships as a PWA). */
export function useDropAndPaste(_enabled: boolean, _handlers: DropAndPaste): boolean {
  return false;
}
