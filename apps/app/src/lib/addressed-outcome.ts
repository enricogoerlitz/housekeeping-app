/**
 * What a page does with the id in its address (spec 0019, REQ-017; spec 0208, REQ-001, L13-01).
 * `lookup` is where the id lies: in the active household (`shown`), in another own one
 * (`switch`) or nowhere (`missing`). `shownBefore` is the id this page last showed in the active
 * household: when the person changed the household under the page, the same id now lies in the
 * one she left, and the page must not switch back (`left`). A fresh address still switches.
 */
export function addressedOutcome(
  lookup: 'shown' | 'switch' | 'missing' | undefined,
  id: string | undefined,
  shownBefore: string | undefined,
): 'shown' | 'switching' | 'left' | 'missing' | 'none' {
  if (lookup === undefined || id === undefined) return 'none';
  if (lookup === 'shown') return 'shown';
  if (lookup === 'missing') return 'missing';
  return shownBefore === id ? 'left' : 'switching';
}

/**
 * Spec 0215, REQ-010 (C14-03): the id a page remembers as shown. Kept while it stands in the
 * address, forgotten once the page took it out (`left`): a later link to it (the bell, the agent,
 * a reload) then switches to its household again instead of showing nothing.
 */
export function rememberShown(
  shownBefore: string | undefined,
  lookup: 'shown' | 'switch' | 'missing' | undefined,
  id: string | undefined,
): string | undefined {
  if (id === undefined) return undefined;
  return lookup === 'shown' ? id : shownBefore;
}
