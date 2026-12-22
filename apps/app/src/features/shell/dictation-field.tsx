import { keepCaret, type LiveSegment } from '@housekeeping/core';
import { COMPOSER, IconButton, Text, TextField, type TextFieldProps } from '@housekeeping/ui';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ComponentRef,
  type ReactNode,
  type Ref,
} from 'react';
import { Platform, View, type TextInput } from 'react-native';

import { useOnlineOnly } from '@/features/shell/offline';
import { features } from '@/lib/features';
import type { PromptDictation } from '@/lib/use-prompt-dictation';

/**
 * A text field of the AI (spec 0040, REQ-002) with a microphone: the first tap listens, the
 * second puts what was understood at the cursor (core insertAtCursor, AC-008). While listening,
 * the words appear live inside the field at the cursor, not in a line below it (spec 0040,
 * decision 6). The field stays editable meanwhile (spec 0068, Nachtrag 04.12.2026): what the
 * person types stays, the words go on at their place, and her cursor stays where she types. A
 * refused microphone shows how to allow it, and typing goes on (AC-009). Online only, like the AI;
 * only where the browser has a speech recognition (spec 0105, Nachtrag 08.12.2026).
 *
 * `dictation` comes from `usePromptDictation` in the window, so its send — the composer's send
 * button or the window's primary action — finishes the dictation first (spec 0068). The field
 * going away stops listening and sends nothing (AC-008).
 */
export function DictationField(
  props: Omit<TextFieldProps, 'value' | 'onChangeText' | 'right' | 'onSelectionChange'> & {
    value: string;
    onChangeText: (text: string) => void;
    dictation: PromptDictation;
    /** After the microphone inside the field, e.g. the send button of a composer. */
    trailing?: ReactNode;
    /** The cursor or selection, also for the field's owner (the agent's badges, spec 0067). */
    onSelection?: (selection: { start: number; end: number }) => void;
    /**
     * The microphone's hint below the field; `false` where the owner shows it with its other hints
     * (the agent's floating field, spec 0175, AC-010).
     */
    errorBelow?: boolean;
  },
) {
  const {
    value,
    onChangeText,
    dictation,
    testID,
    trailing,
    onSelection,
    inputRef,
    errorBelow = true,
    ...field
  } = props;
  const online = useOnlineOnly();
  const { cancel } = dictation;
  useEffect(() => cancel, [cancel]);
  const listening = dictation.status === 'listening';
  const busy = dictation.status === 'starting' || dictation.status === 'stopping';
  const hearing = dictation.hearing;
  const caret = useLiveCaret(hearing, dictation.shown, dictation.segment, inputRef);

  // Spec 0105, Nachtrag 08.12.2026: no microphone where the browser cannot dictate.
  const mic =
    features.aiRecipes && dictation.available && online.disabled === false ? (
      <IconButton
        icon="mic"
        label={listening ? 'Diktat beenden' : 'Diktieren'}
        // Preview feedback 28.11.: a running dictation is a breathing ring, never the filled
        // "Senden" next to it (Wolke drew both the same).
        variant={listening ? 'live' : 'plain'}
        disabled={busy || field.editable === false}
        onPress={dictation.toggle}
        testID={testID ? `${testID}-mic` : undefined}
      />
    ) : undefined;

  return (
    <View style={{ gap: 6 }}>
      <TextField
        {...field}
        value={hearing ? dictation.shown : value}
        // Spec 0075, REQ-022: the ring only once the recogniser has started (microphone open,
        // connection up), not at the tap: then speaking is heard.
        listening={listening}
        inputRef={caret.ref}
        followEnd={hearing && !dictation.edited}
        placeholder={hearing && !value ? 'Ich höre zu …' : field.placeholder}
        onChangeText={(text) => {
          caret.typed(text);
          onChangeText(dictation.edit(text));
          dictation.typed();
        }}
        onSelectionChange={(event) => {
          caret.select(event.nativeEvent.selection.end);
          dictation.select(event.nativeEvent.selection);
          onSelection?.(event.nativeEvent.selection);
        }}
        right={
          trailing ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: field.composer ? COMPOSER.gap : 2,
              }}
            >
              {mic}
              {trailing}
            </View>
          ) : (
            mic
          )
        }
        testID={testID}
      />
      {dictation.error && errorBelow ? (
        <Text variant="small" color="warn" testID={testID ? `${testID}-mic-error` : undefined}>
          {dictation.error}
        </Text>
      ) : null}
    </View>
  );
}

function setRef<T>(ref: Ref<T> | undefined, node: T | null): void {
  if (typeof ref === 'function') ref(node);
  else if (ref) ref.current = node;
}

/**
 * Spec 0068, AC-020: new live words change the field's value, and the browser then puts the cursor
 * at the end. Where the person is typing, it goes back to her place (core `keepCaret`).
 */
function useLiveCaret(
  hearing: boolean,
  shown: string,
  segment: LiveSegment,
  inputRef: Ref<ComponentRef<typeof TextInput>> | undefined,
) {
  const node = useRef<unknown>(null);
  const ref = useCallback(
    (field: ComponentRef<typeof TextInput> | null) => {
      node.current = field;
      setRef(inputRef, field);
    },
    [inputRef],
  );
  const caret = useRef<number | undefined>(undefined);
  const typed = useRef<string | undefined>(undefined);
  const last = useRef({ shown, segment });
  useLayoutEffect(() => {
    const before = last.current;
    last.current = { shown, segment };
    if (!hearing || Platform.OS !== 'web' || before.shown === shown) return;
    const field = node.current;
    if (!(field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement)) return;
    // Her own typing: the browser has the cursor right already.
    if (typed.current === shown || document.activeElement !== field) {
      caret.current = field.selectionEnd ?? undefined;
      return;
    }
    if (caret.current === undefined) return;
    const at = keepCaret(caret.current, before.segment, segment);
    field.setSelectionRange(at, at);
    caret.current = at;
  }, [hearing, shown, segment]);
  return {
    ref,
    typed: (text: string) => {
      typed.current = text;
    },
    select: (end: number) => {
      caret.current = end;
    },
  };
}
