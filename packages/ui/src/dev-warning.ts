// A hint in the console while developing (spec 0167, REQ-001, REQ-002): the two silent traps of
// windows and the iPhone keyboard say what to use instead. Metro folds `__DEV__` to false in a
// production export; the tests have none and see the hints.
declare const __DEV__: boolean | undefined;

export function devWarning(message: string): void {
  if (typeof __DEV__ !== 'undefined' && !__DEV__) return;
  console.warn(message);
}
