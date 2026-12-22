import {
  createRequestSlot,
  focusAfterChange,
  focusFieldBelow,
  Sheet,
  Stack,
  Text,
  useKeyboard,
} from '@housekeeping/ui';
import { useEffect, useState, useSyncExternalStore } from 'react';

import { useOnlineOnly } from './offline';

/**
 * A small window that asks before something is lost or much changes at once: "Abmelden?",
 * "Rewe Südstadt löschen?", "Alle 30 Haken entfernen?" (spec 0031, AC-061). Offline the confirm
 * button is greyed out with the hint, unless `needsNetwork` is false (sign-out, resetting a
 * packing list, ADR-0013). `onConfirm` may return a hint that keeps the window open.
 */
export function ConfirmDialog(props: {
  title: string;
  message?: string;
  confirmLabel: string;
  /** "Abbrechen" unless given, e.g. "Weiter bearbeiten". */
  cancelLabel?: string;
  /** Default true. */
  needsNetwork?: boolean;
  /** Default: the confirm button deletes or removes (`isDestructiveLabel`). */
  destructive?: boolean;
  onConfirm: () => string | undefined | void;
  onCancel: () => void;
  /** Escape or a tap outside, when it means something else than the cancel button (spec 0056). */
  onDismiss?: () => void;
  testID: string;
}) {
  const online = useOnlineOnly();
  const [error, setError] = useState<string | undefined>();
  const blocked = props.needsNetwork !== false && online.disabled;
  const hint = error ?? (blocked ? online.hint : undefined);
  return (
    <Sheet
      visible
      size="s"
      title={props.title}
      onClose={props.onDismiss ?? props.onCancel}
      testID={props.testID}
      // The head of every window that decides something: "Abbrechen" · question · the named
      // button on phones, both at the bottom on wider screens (spec 0054, REQ-007).
      actions={{
        cancel: {
          label: props.cancelLabel ?? 'Abbrechen',
          onPress: props.onCancel,
          testID: `${props.testID}-cancel`,
        },
        primary: {
          label: props.confirmLabel,
          // Spec 0156, REQ-001 (R-16): deleting is never in the accent, and no ✕ beside
          // „Abbrechen“ (DESIGN.md, „Akzent“, „Fensterkopf“).
          destructive: props.destructive ?? isDestructiveLabel(props.confirmLabel),
          disabled: blocked,
          hint: blocked ? online.hint : undefined,
          onPress: () => setError(props.onConfirm() ?? undefined),
          testID: `${props.testID}-confirm`,
        },
      }}
    >
      {props.message || hint ? (
        <Stack gap={10}>
          {props.message ? <Text testID={`${props.testID}-message`}>{props.message}</Text> : null}
          {hint ? (
            <Text variant="small" color="warn" testID={`${props.testID}-error`}>
              {hint}
            </Text>
          ) : null}
        </Stack>
      ) : null}
    </Sheet>
  );
}

/** The buttons that delete, remove or take back: never in the accent (DESIGN.md, „Akzent“). */
const DESTRUCTIVE_LABELS = new Set(['Löschen', 'Entfernen', 'Zurückziehen']);

function isDestructiveLabel(label: string): boolean {
  return DESTRUCTIVE_LABELS.has(label);
}

/** What "Löschen" asks before it deletes (spec 0036, REQ-012). */
export interface ConfirmRequest {
  /** "„Bless“ löschen?", "Foto entfernen?" */
  title: string;
  message?: string;
  /** "Löschen", "Entfernen" */
  confirmLabel: string;
  /** "Abbrechen" unless given, e.g. "Weiter bearbeiten" (spec 0037, AC-005). */
  cancelLabel?: string;
  /** Default true: offline the confirm button is greyed out with the hint. */
  needsNetwork?: boolean;
  /** Default: „Löschen“, „Entfernen“ and „Zurückziehen“ are (spec 0156, REQ-001). */
  destructive?: boolean;
  /** Runs on the confirm button; a returned hint keeps the window open. */
  onConfirm: () => string | undefined | void;
  /** Default "confirm-delete"; the buttons are `<testID>-confirm` and `<testID>-cancel`. */
  testID?: string;
}

const confirmSlot = createRequestSlot<ConfirmRequest>();

// Spec 0178, REQ-005 (S7-07): the text field that had the cursor last and whether the keyboard is
// up (kept by `ConfirmHost`); a question asked over a page's field gives it back on "Weiter
// bearbeiten", as `focusFieldBelow` does for a window's.
let lastField: HTMLElement | null = null;
let keyboardUp = false;
let askedOver: HTMLElement | null = null;

function isTextField(node: unknown): node is HTMLElement {
  return (
    typeof HTMLElement !== 'undefined' &&
    (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement)
  );
}

/** The page's field the keyboard was up for, none for a window's (`focusFieldBelow`). */
function typedPageField(): HTMLElement | null {
  if (!keyboardUp || !lastField?.isConnected) return null;
  return lastField.closest('[aria-modal="true"]') ? null : lastField;
}

/**
 * Every delete and remove asks first (spec 0036, REQ-012, Entscheidung 1): call this instead of
 * deleting, from a button, a menu or a swipe. Nothing happens until the confirm button; "Abbrechen",
 * Escape and a tap outside leave everything as it is. There is no "Rückgängig" afterwards.
 */
export function confirmFirst(request: ConfirmRequest): void {
  askedOver = typedPageField();
  confirmSlot.open(request);
}

/** Sign-out: the question names an entry of the household, and its window is outside AuthGate. */
export function closeConfirm(): void {
  confirmSlot.close();
}

/**
 * Closing a window with typed text (Escape, a tap outside, "Abbrechen", pulled down) asks
 * "Änderungen verwerfen?" first; an untouched window just closes (review 0003: B-04 for "Neu",
 * I-07 for the windows on the recipe page). The one question of the app for it, with one title
 * (spec 0174, REQ-002).
 */
export function discardFirst(dirty: boolean, close: () => void, testID = 'confirm-discard'): void {
  if (!dirty) {
    close();
    return;
  }
  confirmFirst({
    title: 'Änderungen verwerfen?',
    confirmLabel: 'Verwerfen',
    cancelLabel: 'Weiter bearbeiten',
    needsNetwork: false,
    onConfirm: close,
    testID,
  });
}

/** Shows the open `confirmFirst` request; mounted once at the root, over every window. */
export function ConfirmHost() {
  const request = useSyncExternalStore(
    confirmSlot.subscribe,
    confirmSlot.current,
    confirmSlot.current,
  );
  const keyboard = useKeyboard();
  useEffect(() => {
    keyboardUp = keyboard.open;
  }, [keyboard.open]);
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const remember = (event: FocusEvent) => {
      if (isTextField(event.target)) lastField = event.target;
    };
    document.addEventListener('focusin', remember, true);
    return () => document.removeEventListener('focusin', remember, true);
  }, []);
  if (!request) return null;
  return (
    <ConfirmDialog
      // A new request starts without the hint of the one before.
      key={request.title}
      title={request.title}
      message={request.message}
      confirmLabel={request.confirmLabel}
      cancelLabel={request.cancelLabel}
      needsNetwork={request.needsNetwork}
      destructive={request.destructive}
      onConfirm={() => {
        const hint = request.onConfirm();
        if (!hint) confirmSlot.close(request);
        return hint;
      }}
      // "Weiter bearbeiten" gives the window below its field back, with the keyboard if it was up
      // (spec 0167, REQ-003); Escape or a tap outside only close.
      onCancel={() => {
        focusFieldBelow();
        const field = askedOver;
        if (field?.isConnected)
          focusAfterChange(
            () => undefined,
            () => field,
          );
        confirmSlot.close(request);
      }}
      onDismiss={() => confirmSlot.close(request)}
      testID={request.testID ?? 'confirm-delete'}
    />
  );
}
