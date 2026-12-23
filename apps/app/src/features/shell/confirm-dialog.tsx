import {
  Button,
  createRequestSlot,
  focusFieldBelow,
  Sheet,
  Stack,
  Text,
  toast,
} from '@housekeeping/ui';
import { useState, useSyncExternalStore } from 'react';

import { useOnlineOnly } from './offline';

/**
 * A small window that asks before something is lost or much changes at once: "Abmelden?",
 * "Rewe Südstadt löschen?", "Alle 30 Haken entfernen?" (spec 0031, AC-061). Offline the confirm
 * button is greyed out with the hint, unless `needsNetwork` is false (sign-out, resetting a
 * packing list, ADR-0013). `onConfirm` may return a hint that keeps the window open.
 */
type ConfirmDialogProps = {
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
  /** Spec 0229, REQ-004: a second answer that goes ahead too, e.g. „Nur den Termin entfernen“. */
  alternative?: ConfirmAlternative;
  onCancel: () => void;
  /** Escape or a tap outside, when it means something else than the cancel button (spec 0056). */
  onDismiss?: () => void;
  testID: string;
};

export interface ConfirmAlternative {
  label: string;
  onConfirm: () => string | undefined | void;
}

export function ConfirmDialog(props: ConfirmDialogProps) {
  // Spec 0209, REQ-006 (C13-02): a question that needs no network reads nothing of the cache, so
  // it can also ask on the start screen whose data did not load.
  return props.needsNetwork === false ? (
    <ConfirmSheet {...props} online={ANY_NETWORK} />
  ) : (
    <OnlineConfirm {...props} />
  );
}

const ANY_NETWORK = { disabled: false, hint: undefined };

function OnlineConfirm(props: ConfirmDialogProps) {
  return <ConfirmSheet {...props} online={useOnlineOnly()} />;
}

function ConfirmSheet(
  props: ConfirmDialogProps & { online: { disabled: boolean; hint: string | undefined } },
) {
  const { online } = props;
  const [error, setError] = useState<string | undefined>();
  const blocked = props.needsNetwork !== false && online.disabled;
  const hint = error ?? (blocked ? online.hint : undefined);
  const { alternative } = props;
  const body =
    props.message || hint ? (
      <Stack gap={10}>
        {props.message ? <Text testID={`${props.testID}-message`}>{props.message}</Text> : null}
        {hint ? (
          <Text variant="small" color="warn" testID={`${props.testID}-error`}>
            {hint}
          </Text>
        ) : null}
      </Stack>
    ) : null;
  if (alternative) {
    // Two answers that go ahead are too long for the head: below each other, as when a dish with
    // ingredients on the list is removed (spec 0021, REQ-015). Both remove, so none in the accent.
    return (
      <Sheet
        visible
        size="s"
        title={props.title}
        onClose={props.onDismiss ?? props.onCancel}
        testID={props.testID}
        footer={
          <Stack gap={8}>
            <Button
              label={props.confirmLabel}
              variant="secondary"
              full
              disabled={blocked}
              onPress={() => setError(props.onConfirm() ?? undefined)}
              testID={`${props.testID}-confirm`}
            />
            <Button
              label={alternative.label}
              variant="secondary"
              full
              disabled={blocked}
              onPress={() => setError(alternative.onConfirm() ?? undefined)}
              testID={`${props.testID}-alternative`}
            />
            <Button
              label={props.cancelLabel ?? 'Abbrechen'}
              variant="ghost"
              muted
              full
              onPress={props.onCancel}
              testID={`${props.testID}-cancel`}
            />
          </Stack>
        }
      >
        {body}
      </Sheet>
    );
  }
  return (
    <Sheet
      visible
      question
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
      {body}
    </Sheet>
  );
}

/**
 * The buttons that delete, remove or take back: never in the accent (DESIGN.md, „Akzent“). Spec
 * 0187, REQ-008 (B10-12): „Verwerfen“ too, so „Weiter bearbeiten“ beside it is grey.
 */
const DESTRUCTIVE_LABELS = new Set(['Löschen', 'Entfernen', 'Zurückziehen', 'Verwerfen']);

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
  /** Spec 0229, REQ-004: a second answer that goes ahead too, on a button of its own. */
  alternative?: ConfirmAlternative;
  /** Default "confirm-delete"; the buttons are `<testID>-confirm` and `<testID>-cancel`. */
  testID?: string;
}

const confirmSlot = createRequestSlot<ConfirmRequest>();

/**
 * Every delete and remove asks first (spec 0036, REQ-012, Entscheidung 1): call this instead of
 * deleting, from a button, a menu or a swipe. Nothing happens until the confirm button; "Abbrechen",
 * Escape and a tap outside leave everything as it is. There is no "Rückgängig" afterwards.
 */
export function confirmFirst(request: ConfirmRequest): void {
  // Spec 0207, REQ-011 (L13-03): a toast still standing ("… unter „Woanders kaufen“ · Rückgängig")
  // lay over the question's head, and a tap on its button undid instead. The question needs the
  // whole attention; its undo ends like a newer toast would end it.
  toast.hide();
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
  if (!request) return null;
  const answer = (run: () => string | undefined | void) => () => {
    const hint = run();
    if (!hint) confirmSlot.close(request);
    return hint;
  };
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
      onConfirm={answer(request.onConfirm)}
      alternative={
        request.alternative && {
          label: request.alternative.label,
          onConfirm: answer(request.alternative.onConfirm),
        }
      }
      // "Weiter bearbeiten" gives the window or the page below its field back, with the keyboard if
      // it was up (spec 0167, REQ-003; spec 0178, REQ-005; spec 0184, AC-005); Escape or a tap
      // outside only close.
      onCancel={() => {
        focusFieldBelow();
        confirmSlot.close(request);
      }}
      onDismiss={() => confirmSlot.close(request)}
      testID={request.testID ?? 'confirm-delete'}
    />
  );
}
