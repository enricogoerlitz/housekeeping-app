import { switchHousehold, useAddressedObject, type AddressedKind } from '@housekeeping/api';
import type { Id } from '@housekeeping/core';
import { toast } from '@housekeeping/ui';
import { useNavigation } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { addressedOutcome, rememberShown } from './addressed-outcome';

/**
 * What an id from the address shows (spec 0019, REQ-017): `shown` in the active household;
 * `switching` while the app changes to the own household that holds it (with a toast, AC-051);
 * `missing` when no own household holds it, so the page shows "nicht gefunden" and nothing of the
 * object (AC-050); `none` without an id. Spec 0208, REQ-001 (L13-01): `left` when the person
 * changed the household under a page that showed it; the page does not switch back, and a page
 * pushed onto its stack goes back to the list, so the next visit of that tab shows the new
 * household.
 */
export function useAddressedId(
  kind: AddressedKind,
  id: Id | undefined,
  /**
   * Spec 0215, REQ-010 (C14-03): takes the id out of the address once the household changed under
   * the page (`left`); kept there, a reload or a shared link switched back to the old household.
   * For a tab's page whose detail stands beside the list (desktop).
   */
  clearLeft?: () => void,
): 'shown' | 'switching' | 'left' | 'missing' | 'none' {
  const found = useAddressedObject(kind, id);
  const [shownBefore, setShownBefore] = useState<Id | undefined>();
  const remembered = rememberShown(shownBefore, found?.status, id);
  if (remembered !== shownBefore) setShownBefore(remembered);
  const outcome = addressedOutcome(found?.status, id, remembered);
  const switchTo = outcome === 'switching' && found?.status === 'switch' ? found : undefined;
  useEffect(() => {
    if (!switchTo) return;
    switchHousehold(switchTo.householdId);
    toast.show({ message: `Haushalt „${switchTo.householdName}“ ist jetzt aktiv` });
  }, [switchTo]);
  useLeaveStack(outcome === 'left');
  const clear = useEffectEvent(() => clearLeft?.());
  useEffect(() => {
    if (outcome === 'left') clear();
  }, [outcome]);
  return outcome;
}

/** A page pushed onto a tab's stack whose object the household left: back to the stack's list. */
function useLeaveStack(left: boolean): void {
  const navigation = useNavigation();
  useEffect(() => {
    if (!left || (navigation.getState()?.index ?? 0) === 0) return;
    // Only a stack's pages have it (StackActions.popToTop): a tab's page or a window keeps its place.
    (navigation as { popToTop?: () => void }).popToTop?.();
  }, [left, navigation]);
}

/**
 * `haushalt` from a notification's link (spec 0013, Decision 12): an own household becomes active
 * (`switchHousehold` ignores any other id), then the parameter leaves the address (spec 0019,
 * Decision 5).
 */
export function useHandedHousehold(
  householdId: Id | undefined,
  replace: (patch: { haushalt: undefined }) => void,
): void {
  useEffect(() => {
    if (!householdId) return;
    switchHousehold(householdId);
    replace({ haushalt: undefined });
  }, [householdId, replace]);
}

/**
 * An object parameter whose object is not in the active household (AC-052): a toast with
 * `message`, no window, and `clear` removes the parameter. An object that was shown and then
 * removed (another device) just closes, with `goneMessage` if given.
 */
export function useMissingObject(
  id: Id | undefined,
  present: boolean,
  message: string,
  clear: () => void,
  /**
   * Said instead of nothing when the shown object went away, e.g. "Milch steht nicht mehr …"; a
   * function is asked at that moment (what was typed in its window, spec 0207, REQ-014).
   */
  goneMessage?: string | (() => string),
): void {
  const seen = useRef<Id | undefined>(undefined);
  useEffect(() => {
    if (present && id) seen.current = id;
  }, [present, id]);
  const missing = id !== undefined && !present;
  useEffect(() => {
    if (!missing) return;
    if (seen.current !== id) toast.show({ message });
    else if (goneMessage) {
      toast.show({ message: typeof goneMessage === 'function' ? goneMessage() : goneMessage });
    }
    clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per missing id
  }, [missing, id]);
}
