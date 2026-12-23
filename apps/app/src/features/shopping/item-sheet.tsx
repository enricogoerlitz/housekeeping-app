import {
  commitHeld,
  ITEM_NOTE_MAX_LENGTH,
  removeItemOrigin,
  setItemChecked,
  setItemNote,
  setManualAmount,
  snapshot,
  useAreas,
  useArticlesById,
  useCurrentMemberId,
  useMembers,
  useShoppingItems,
  type ItemRemoval,
} from '@housekeeping/api';
import {
  AMOUNT_NOT_RECOGNIZED,
  doneByLabel,
  itemCount,
  manualAmountText,
  noteChangeHint,
  originRows,
  parseItemAmount,
  summarizeItem,
  type Id,
  type ShoppingItem,
} from '@housekeeping/core';
import {
  Button,
  Icon,
  IconButton,
  List,
  ListRow,
  Notice,
  Row,
  Sheet,
  Stack,
  Text,
  TextField,
  toast,
} from '@housekeeping/ui';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { MergeArticleDialog } from '@/features/articles/merge-article-dialog';
import { useArticleEditor } from '@/features/articles/article-sheet';
import { confirmFirst, discardFirst } from '@/features/shell/confirm-dialog';
import { UnitsHint } from '@/features/shell/units-hint';
import { undoAction, useOnlineOnly } from '@/features/shell/offline';
import { AreaPicker } from '@/features/stores/area-picker';

import { CountStepper, removeAfterAsking } from './item-controls';
import { useDatedOrigins } from './origin-line';
import { errorMessage } from '@/features/shell/error-message';
import { useHeldSave } from '@/features/shell/held-save';

const NOTE_TOO_LONG = `Höchstens ${ITEM_NOTE_MAX_LENGTH} Zeichen`;
const FAILED = 'Das hat nicht geklappt.';

type Step = 'main' | 'area' | 'article';

/**
 * "Als erledigt markieren" and the swipe to the right on "Liste" (spec 0025, REQ-006): the store
 * action "abhaken" with onList, offline too, with "Rückgängig".
 */
export function checkOnList(itemId: Id, name: string): void {
  setItemChecked(itemId, true, { onList: true });
  toast.show({
    message: `${name} erledigt`,
    actionLabel: 'Rückgängig',
    onAction: () => setItemChecked(itemId, false),
  });
}

/**
 * A tap on a row under "Erledigt" (spec 0215, REQ-020, L14-14): open again at once, and said like
 * ticking it, with "Rückgängig" that ticks it again.
 */
export function reopenOnList(itemId: Id, name: string): void {
  setItemChecked(itemId, false);
  toast.show({
    message: `${name} wieder offen`,
    actionLabel: 'Rückgängig',
    onAction: () => setItemChecked(itemId, true, { onList: true }),
  });
}

/** One origin from a recipe with its amount and ✕ (AC-010, AC-011). */
function OriginRow(props: {
  label: string;
  amount: string;
  disabled: boolean;
  hint: string | undefined;
  onRemove: () => void;
  testID: string;
}) {
  return (
    <ListRow
      title={props.label}
      trailing={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {props.amount ? (
            <Text color="muted" testID={`${props.testID}-amount`}>
              {props.amount}
            </Text>
          ) : null}
          <IconButton
            icon="x"
            label={`${props.label} entfernen`}
            disabled={props.disabled}
            hint={props.hint}
            onPress={props.onRemove}
            testID={`${props.testID}-remove`}
          />
        </View>
      }
      testID={props.testID}
    />
  );
}

/** The editor of "Artikel bearbeiten ›" inside the item's window; ✕ and "Fertig" lead back. */
function ArticleStep(props: {
  articleId: Id;
  onBack: () => void;
  onMerge: (id: Id) => void;
  /** Whether a synonym is typed and not added yet, so the window's ✕ asks too. */
  onTyped: (typed: boolean) => void;
}) {
  const editor = useArticleEditor({
    articleId: props.articleId,
    onClose: props.onBack,
    onMerge: props.onMerge,
  });
  const { onTyped } = props;
  useEffect(() => onTyped(editor.typed), [onTyped, editor.typed]);
  return (
    <Stack gap={12}>
      <Button
        label="Zurück zum Posten"
        icon="chevron-left"
        variant="link"
        size="sm"
        // Spec 0178, REQ-002 (E7-06): a typed synonym does not go without a question.
        onPress={() => discardFirst(editor.typed, props.onBack)}
        testID="item-article-back"
      />
      {editor.body}
      {editor.footer}
    </Stack>
  );
}

/**
 * "Posten bearbeiten" (spec 0006, REQ-004; spec 0025, REQ-003 to REQ-006, REQ-010): Menge, "Von
 * Hand", Zusatz with the hint on recipe Zusätze, Bereich, "Artikel bearbeiten ›", the origins
 * with ✕, "Als erledigt markieren", "Entfernen" and "Fertig". Reads the item live; when someone
 * else removes it, `onGone` tells the list (AC-013).
 */
export function ItemSheet(props: {
  itemId: Id;
  name: string;
  onClose: () => void;
  onGone: () => void;
  /** What is typed and not saved yet, for the hint if the item goes (spec 0207, REQ-014). */
  onTyped?: (typed: string | undefined) => void;
}) {
  const items = useShoppingItems();
  const item = items.find((candidate) => candidate.id === props.itemId);
  const { onGone } = props;
  useEffect(() => {
    if (!item) onGone();
  }, [item, onGone]);
  if (!item) return null;
  return <ItemEditor {...props} item={item} />;
}

function ItemEditor(props: {
  item: ShoppingItem;
  name: string;
  onClose: () => void;
  onGone: () => void;
  onTyped?: (typed: string | undefined) => void;
}) {
  const { item } = props;
  const articlesById = useArticlesById();
  const areas = useAreas();
  const online = useOnlineOnly();
  const members = useMembers();
  const me = useCurrentMemberId();
  const dated = useDatedOrigins();
  const initialNote = summarizeItem(item).notes.join(', ');
  const initialManual = manualAmountText(item);
  const [note, setNote] = useState(initialNote);
  const [manual, setManual] = useState(initialManual);
  const [error, setError] = useState<string | undefined>();
  // Spec 0192, REQ-005 (O11-01): the window waits for the server; a lost connection keeps it open.
  const held = useHeldSave();
  const { saving, notSaved } = held;
  const [step, setStep] = useState<Step>('main');
  const [merging, setMerging] = useState<Id | undefined>();
  const [synonymTyped, setSynonymTyped] = useState(false);

  const article = articlesById[item.articleId];
  const name = article?.name ?? props.name;
  const area = areas.find((candidate) => candidate.id === article?.areaId);
  const count = itemCount(item);
  const totalAmount = summarizeItem(item).amount;
  const tooLong = note.trim().length > ITEM_NOTE_MAX_LENGTH;
  const manualAmount = count === undefined ? parseItemAmount(manual) : {};
  const manualError = manualAmount === undefined ? AMOUNT_NOT_RECOGNIZED : undefined;
  const noteHint = note.trim() === initialNote.trim() ? undefined : noteChangeHint(item, note);

  const noteChanged = note.trim() !== initialNote.trim();
  const manualChanged = count === undefined && manual.trim() !== initialManual.trim();
  const typed = [noteChanged ? note : '', manualChanged ? manual : '']
    .map((text) => text.trim())
    .filter(Boolean)
    .join(', ');
  const { onTyped } = props;
  useEffect(() => {
    onTyped?.(typed || undefined);
  }, [typed, onTyped]);

  const done = async () => {
    if (tooLong || manualError || saving || (online.disabled && (noteChanged || manualChanged))) {
      return;
    }
    if (!noteChanged && !manualChanged) {
      props.onClose();
      return;
    }
    setError(undefined);
    const restore = snapshot();
    const result = await held.run(async () => {
      if (noteChanged) await commitHeld(() => setItemNote(item.id, note));
      if (!manualChanged) return { gone: false, removed: false };
      const change = await commitHeld(() => setManualAmount(item.id, manual));
      return change === null ? { gone: true, removed: false } : { gone: false, ...change };
    }, name);
    if (!result.ok) {
      if (held.isOpen()) setError(result.message);
      return;
    }
    if (result.value.gone) {
      props.onGone();
      return;
    }
    const { removed } = result.value;
    props.onClose();
    if (removed) {
      toast.show({
        message: `${name} entfernt`,
        actionLabel: 'Rückgängig',
        onAction: undoAction(restore),
      });
    }
  };

  // Taking one origin off asks first (spec 0036, Entscheidung 1).
  const removeOrigin = (label: string, ids: Id[]) =>
    confirmFirst({
      title: `„${label}“ entfernen?`,
      confirmLabel: 'Entfernen',
      onConfirm: () => {
        let result: ItemRemoval | null;
        try {
          result = removeItemOrigin(item.id, ids);
        } catch (caught) {
          return errorMessage(caught, FAILED);
        }
        if (result === null) {
          props.onGone();
          return;
        }
        if (result.removed) props.onClose();
        toast.show({ message: result.removed ? `${name} entfernt` : `${label} entfernt` });
      },
      testID: 'confirm-remove-origin',
    });

  // Spec 0174, REQ-001 (E6-03): a typed Zusatz or amount asks before it goes; the stepper saves
  // at once and loses nothing.
  const dirty = noteChanged || manualChanged;
  const close = () => discardFirst(dirty, props.onClose);

  const markDone = () => {
    props.onClose();
    checkOnList(item.id, name);
  };
  // Spec 0191, REQ-002 (Z11-05): checked meanwhile (another device) — the window says so.
  const reopen = () => {
    props.onClose();
    setItemChecked(item.id, false);
  };
  const doneBy = doneByLabel(item.checkedBy, me, members);
  const remove = () => removeAfterAsking(item.id, name, props.onClose);

  if (step === 'area') {
    return (
      <Sheet
        visible
        size="m"
        title={`Bereich für ${name}`}
        onClose={close}
        // "‹ Zurück" top left, as in every window's head (spec 0090, REQ-008).
        actions={{
          cancel: {
            label: 'Zurück',
            icon: 'chevron-left',
            onPress: () => setStep('main'),
            testID: 'item-area-back',
          },
        }}
        step={1}
        testID="item-sheet"
      >
        <AreaPicker
          articleId={item.articleId}
          currentAreaId={article?.areaId}
          onPicked={() => setStep('main')}
          testID="item-area"
        />
      </Sheet>
    );
  }

  if (step === 'article') {
    return (
      <Sheet
        visible
        size="m"
        title="Artikel bearbeiten"
        // Spec 0178, REQ-002 (E7-06): ✕ asks for a typed synonym too.
        onClose={() => discardFirst(dirty || synonymTyped, props.onClose)}
        step={1}
        testID="item-sheet"
      >
        <ArticleStep
          articleId={item.articleId}
          onBack={() => {
            setSynonymTyped(false);
            setStep('main');
          }}
          onMerge={setMerging}
          onTyped={setSynonymTyped}
        />
        {merging ? (
          <MergeArticleDialog
            sourceId={item.articleId}
            targetId={merging}
            onCancel={() => setMerging(undefined)}
            onMerged={() => {
              setMerging(undefined);
              props.onClose();
            }}
          />
        ) : null}
      </Sheet>
    );
  }

  const origins = originRows(dated(item));
  // Spec 0202, REQ-007 (O12-04): a failed save ("Nicht gespeichert – keine Verbindung.") says it; the
  // fields do not repeat the offline sentence under it.
  const fieldOffline = error ? undefined : online.hint;
  const footer = (
    <Row gap={10} style={{ justifyContent: 'space-between' }} wrap>
      <Button
        label="Entfernen"
        icon="trash"
        variant="ghost"
        disabled={online.disabled}
        hint={online.hint}
        onPress={remove}
        testID="item-sheet-remove"
      />
      {item.checked ? (
        <Button
          label="Wieder auf die Liste"
          icon="undo"
          variant="secondary"
          onPress={reopen}
          testID="item-sheet-reopen"
        />
      ) : (
        <Button
          label="Als erledigt markieren"
          icon="check"
          variant="secondary"
          onPress={markDone}
          testID="item-sheet-check"
        />
      )}
    </Row>
  );

  return (
    <Sheet
      visible
      size="m"
      title={name}
      onClose={close}
      footer={footer}
      step={0}
      actions={{
        // Spec 0171, REQ-008 (BL-15): beside "Abbrechen" the button says what it does.
        primary: {
          label: notSaved ? 'Erneut versuchen' : 'Speichern',
          // Spec 0192, REQ-007 (O11-04): offline a typed Zusatz or amount cannot be saved; the
          // field says why, once.
          disabled: tooLong || manualError !== undefined || saving || (online.disabled && dirty),
          hint: online.disabled && dirty ? online.hint : undefined,
          onPress: () => void done(),
          testID: 'item-sheet-done',
        },
      }}
      testID="item-sheet"
    >
      <Stack gap={18}>
        {item.checked ? (
          <Notice
            icon="check"
            text={doneBy ? `Erledigt · ${doneBy}` : 'Erledigt'}
            testID="item-sheet-checked"
          />
        ) : null}
        {/* Spec 0171, REQ-008 (BL-15): no empty "Menge" row. */}
        {count !== undefined || totalAmount ? (
          <List>
            <ListRow
              title="Menge"
              // Spec 0203, REQ-009 (T12-06): the same stepper as on the list, it counts at once
              // (offline too, as a store action); „Abbrechen“ does not take it back.
              subtitle={count !== undefined ? 'Gilt sofort' : undefined}
              trailing={
                count !== undefined ? (
                  <CountStepper
                    itemId={item.id}
                    name={name}
                    count={count}
                    onRemoved={props.onClose}
                    testID="item-sheet-count"
                  />
                ) : (
                  <Text variant="bodyStrong" testID="item-sheet-amount">
                    {totalAmount}
                  </Text>
                )
              }
            />
          </List>
        ) : null}
        {count === undefined ? (
          <TextField
            label="Eigene Menge"
            value={manual}
            onChangeText={(value) => {
              setManual(value);
              setError(undefined);
              held.clearNotSaved();
            }}
            placeholder="z. B. 500 g oder 2"
            hint={fieldOffline ?? 'Kommt zu den Mengen aus Rezepten dazu. Leer: keine eigene Menge'}
            editable={!online.disabled}
            error={manualError}
            returnKeyType="done"
            onSubmitEditing={() => void done()}
            testID="item-sheet-manual"
          />
        ) : null}
        {count === undefined ? <UnitsHint testID="item-sheet-units" /> : null}
        <TextField
          label="Zusatz"
          value={note}
          onChangeText={(value) => {
            setNote(value);
            setError(undefined);
            held.clearNotSaved();
          }}
          placeholder="z. B. laktosefrei"
          hint={fieldOffline ?? 'Erscheint in Klammern hinter dem Artikel'}
          editable={!online.disabled}
          error={tooLong ? NOTE_TOO_LONG : undefined}
          returnKeyType="done"
          onSubmitEditing={() => void done()}
          testID="item-sheet-note"
        />
        {noteHint && !online.hint ? (
          <Text variant="small" color="warn" testID="item-sheet-note-hint">
            {noteHint}
          </Text>
        ) : null}
        {error ? (
          <Text variant="small" color="warn" testID="item-sheet-error">
            {error}
          </Text>
        ) : null}
        <List>
          <ListRow
            title="Bereich"
            trailing={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
                <Text color="muted" numberOfLines={1} testID="item-sheet-area-name">
                  {area?.name ?? 'Ohne Bereich'}
                </Text>
                <Icon name="chevron-right" size={18} color="muted" />
              </View>
            }
            accessibilityLabel={`Bereich: ${area?.name ?? 'Ohne Bereich'}`}
            onPress={() => setStep('area')}
            testID="item-sheet-area"
          />
          <ListRow
            title="Artikel bearbeiten"
            trailing={<Icon name="chevron-right" size={18} color="muted" />}
            onPress={() => setStep('article')}
            testID="item-sheet-article"
          />
        </List>
        {origins.length > 0 ? (
          <View>
            <Text variant="smallStrong" style={{ marginBottom: 6 }}>
              Herkunft
            </Text>
            <List testID="item-sheet-origins">
              {origins.map((origin, index) => (
                <OriginRow
                  key={origin.label}
                  label={origin.label}
                  amount={origin.amount}
                  disabled={online.disabled}
                  hint={online.hint}
                  onRemove={() => removeOrigin(origin.label, origin.contributionIds)}
                  testID={`item-sheet-origin-${index}`}
                />
              ))}
            </List>
          </View>
        ) : null}
      </Stack>
    </Sheet>
  );
}
