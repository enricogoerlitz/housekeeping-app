import {
  addShoppingItemSaved,
  useActiveHouseholdId,
  useArticles,
  type AddedItem,
} from '@housekeeping/api';
import {
  formatAmount,
  matchSearchOrCreate,
  parseSmartInput,
  suggestSimilarArticle,
  type Article,
  type SmartInput,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  ComposerBar,
  focusAfterChange,
  IconButton,
  Text,
  TextField,
  useFinePointer,
  useKeptDraft,
} from '@housekeeping/ui';
import { useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { ScrollView, View, type TextInput } from 'react-native';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';

const MAX_SUGGESTIONS = 4;

function amountText(parsed: SmartInput): string | undefined {
  if (parsed.qty !== undefined) return formatAmount(parsed.qty, parsed.unit);
  if (parsed.count !== undefined) return `${parsed.count}×`;
  return undefined;
}

/** The typed line with the article name replaced, so a suggestion keeps amount and note. */
function withName(parsed: SmartInput, name: string): string {
  const amount =
    parsed.qty !== undefined
      ? formatAmount(parsed.qty, parsed.unit)
      : parsed.count !== undefined
        ? String(parsed.count)
        : '';
  return [amount, name, parsed.note ? `(${parsed.note})` : '']
    .filter((part) => part !== '')
    .join(' ');
}

function ChipRow(props: { children: ReactNode; testID?: string }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <View testID={props.testID} style={{ flexDirection: 'row', gap: 8, paddingVertical: 2 }}>
        {props.children}
      </View>
    </ScrollView>
  );
}

/**
 * "Was fehlt?" on the list and "Posten hinzufügen" in "Einkaufen" (spec 0025, REQ-002, REQ-012):
 * one input with live preview, the matching articles of the one search (REQ-009), the brake
 * "Meinst du …?" and a plus "Hinzufügen"; on the list also dictation and the assistant. No tiles
 * of frequent articles (ER-31). Adding works offline too (offline queue, ADR-0008 addendum).
 */
export function SmartComposer(props: {
  /** Without it there is no microphone button (AI switched off, spec 0005, AC-044). */
  onDictate?: () => void;
  /** Listening right now: the microphone button stops it. */
  dictating?: boolean;
  /** Dictation needs the network (offline) or is starting/stopping. */
  dictateDisabled?: boolean;
  /** Without it there is no assistant button (AI switched off). */
  onAssistant?: () => void;
  /** Spec 0227: the caller's pane of glass holds the field; else the list's input bar. */
  inGlass?: boolean;
  placeholder?: string;
  label?: string;
  inputTestID?: string;
  submitTestID?: string;
  /** E.g. for "Neu → Listeneintrag" of the Übersicht, which puts the cursor here. */
  inputRef?: RefObject<ComponentRef<typeof TextInput> | null>;
  /** Runs after an item went on the list, e.g. for a hint in "Einkaufen". */
  onAdded?: (added: AddedItem) => void;
  /** Right of the field, e.g. the list's "Einkaufen" (spec 0175, AC-013). */
  beside?: ReactNode;
  /** Where the field stands ("liste", "einkaufen"): its typed line outlives the page. */
  draftKey: string;
}) {
  const articles = useArticles();
  // Spec 0180, REQ-005 (E8-07): "Zur Liste" and back still shows what was typed and not added.
  // Spec 0187, REQ-001 (C10-02): per household, so another household's list never shows it.
  const householdId = useActiveHouseholdId();
  const [text, keepText] = useKeptDraft(`smart-composer:${householdId}:${props.draftKey}`);
  const shown = useRef(text);
  const setText = (value: string) => {
    shown.current = value;
    keepText(value);
  };
  const [error, setError] = useState<string | undefined>();
  // "Meinst du Kokosmilch?" (AC-031): a typed name close to an article waits for "Ja" or
  // "Trotzdem neu" instead of creating a second article.
  const [brake, setBrake] = useState<{ line: string; similar: Article } | undefined>();
  // A tap on "+" or a chip gives the cursor back to the same field within the tap, so the keyboard
  // stays open on the iPhone (code review 03.12.; spec 0055, REQ-001).
  const ownField = useRef<ComponentRef<typeof TextInput>>(null);
  const field = props.inputRef ?? ownField;
  // Spec 0107, REQ-002: with the cursor in the empty field a touch screen shows "Tastatur
  // schließen" where "Hinzufügen" stands; a computer has no keyboard on the screen to close.
  const [focused, setFocused] = useState(false);
  const finePointer = useFinePointer();

  const parsed = parseSmartInput(text);
  const suggestions = parsed
    ? matchSearchOrCreate(parsed.name, articles, { limit: MAX_SUGGESTIONS }).matches
    : [];
  const amount = parsed ? amountText(parsed) : undefined;
  const empty = text.trim() === '';
  const closesKeyboard = empty && focused && !finePointer;
  const submitTestID = props.submitTestID ?? 'smart-submit';

  const send = (line: string, checkSimilar: boolean) => {
    const typed = parseSmartInput(line);
    const similar = checkSimilar && typed ? suggestSimilarArticle(typed.name, articles) : undefined;
    if (similar) {
      setBrake({ line, similar });
      return;
    }
    setBrake(undefined);
    try {
      const { added, saved } = addShoppingItemSaved(line);
      setText('');
      setError(undefined);
      if (added) props.onAdded?.(added);
      // Spec 0180, REQ-011 (E8-13): refused by the server (the hint says so), the line comes back
      // into the field, unless something new was typed meanwhile.
      saved.catch(() => {
        if (shown.current === '') setText(line);
      });
    } catch (caught) {
      setError(errorMessage(caught, FAILED_MESSAGE));
    }
  };
  const submit = (line: string, refocus: boolean, checkSimilar = true) => {
    if (!line.trim()) return;
    if (refocus)
      focusAfterChange(
        () => send(line, checkSimilar),
        () => field.current,
      );
    else send(line, checkSimilar);
  };

  const suggested = (
    <>
      {brake ? (
        <View
          testID="smart-brake"
          style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}
        >
          <Text variant="small" style={{ flexShrink: 1 }}>
            {`Meinst du ${brake.similar.name}?`}
          </Text>
          <Button
            label="Ja"
            size="sm"
            variant="secondary"
            testID="smart-brake-accept"
            onPress={() => {
              const typed = parseSmartInput(brake.line);
              if (typed) submit(withName(typed, brake.similar.name), true, false);
            }}
          />
          <Button
            label="Trotzdem neu"
            size="sm"
            variant="link"
            testID="smart-brake-create"
            onPress={() => submit(brake.line, true, false)}
          />
        </View>
      ) : null}
      {parsed ? (
        <>
          <ChipRow testID="smart-preview">
            {amount ? <Chip label={`Menge ${amount}`} /> : null}
            <Chip label={`Artikel ${parsed.name}`} />
            {parsed.note ? <Chip label={`Zusatz ${parsed.note}`} /> : null}
          </ChipRow>
          {suggestions.length > 0 ? (
            <ChipRow testID="smart-suggestions">
              {suggestions.map((match) => (
                <Chip
                  key={match.item.id}
                  label={
                    match.matchedSynonym
                      ? `${match.item.name} · auch: ${match.matchedSynonym}`
                      : match.item.name
                  }
                  icon="plus"
                  // Spec 0207, REQ-006 (A13-01): the cursor stays, so Android's keyboard and the
                  // tab bar do not move the row before the click lands.
                  keepsField
                  testID={`suggestion-${match.item.id}`}
                  onPress={() => submit(withName(parsed, match.item.name), true)}
                />
              ))}
            </ChipRow>
          ) : null}
        </>
      ) : null}
    </>
  );
  // Spec 0227: on phones the field and its buttons lie in one pane of glass; elsewhere in a bar.
  const content = (
    <>
      {props.inGlass ? (
        brake || parsed ? (
          <View style={{ gap: 8, padding: 10, paddingBottom: 4, overflow: 'hidden' }}>
            {suggested}
          </View>
        ) : null
      ) : (
        suggested
      )}
      <View
        style={{
          flexDirection: 'row',
          alignItems: props.inGlass ? 'center' : 'flex-start',
          gap: props.inGlass ? 2 : 8,
        }}
      >
        <View style={{ flex: 1 }}>
          <TextField
            inputRef={field}
            value={text}
            onChangeText={(value) => {
              setText(value);
              setError(undefined);
              setBrake(undefined);
            }}
            placeholder={props.placeholder ?? 'Was fehlt? z. B. 2 Käse'}
            accessibilityLabel={props.label ?? 'Artikel hinzufügen'}
            returnKeyType="done"
            blurOnSubmit={false}
            onSubmitEditing={() => submit(text, false)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            error={error}
            round
            bare={props.inGlass}
            testID={props.inputTestID ?? 'smart-input'}
            right={
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {props.onAssistant ? (
                  <IconButton
                    icon="sparkles"
                    label="Assistent"
                    testID="list-assistant"
                    onPress={props.onAssistant}
                  />
                ) : null}
                {props.onDictate ? (
                  <IconButton
                    icon="mic"
                    label={props.dictating ? 'Aufnahme beenden' : 'Sprechen'}
                    variant={props.dictating ? 'filled' : 'plain'}
                    disabled={props.dictateDisabled}
                    testID="dictate"
                    onPress={props.onDictate}
                  />
                ) : null}
                {closesKeyboard ? (
                  <IconButton
                    icon="chevron-down"
                    label="Tastatur schließen"
                    variant="soft"
                    testID={submitTestID.replace(/submit$/, 'dismiss')}
                    onPress={() => field.current?.blur()}
                  />
                ) : (
                  <IconButton
                    icon="plus"
                    label="Hinzufügen"
                    variant={props.inGlass && empty ? 'plain' : 'filled'}
                    disabled={empty}
                    // Spec 0207, REQ-006 (A13-01): as a suggestion; the keyboard stays for the next.
                    keepsField
                    testID={submitTestID}
                    onPress={() => submit(text, true)}
                  />
                )}
              </View>
            }
          />
        </View>
        {props.beside}
      </View>
    </>
  );

  if (props.inGlass)
    return (
      <View testID="composer" style={{ paddingVertical: 4, paddingLeft: 6, paddingRight: 8 }}>
        {content}
      </View>
    );
  return <ComposerBar testID="composer">{content}</ComposerBar>;
}
