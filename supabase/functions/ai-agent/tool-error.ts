// Answer quality 03.12. (G04): a card tool that failed ("Sucht Bilder · gerade nicht erreichbar")
// ended the answer without a word. Its output goes back to the model instead, which says so in one
// sentence and offers another way.

/** Whether a tool's output reports an error or that nothing was shown (`"shown": false`). */
export function failedOutput(output: string): boolean {
  try {
    const value: unknown = JSON.parse(output);
    if (typeof value !== 'object' || value === null) return false;
    return 'error' in value || ('shown' in value && value.shown === false);
  } catch {
    return false;
  }
}
