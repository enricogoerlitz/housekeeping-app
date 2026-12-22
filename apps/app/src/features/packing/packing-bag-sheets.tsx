import {
  createPackingBagSaved,
  removePackingBagItem,
  renamePackingBag,
  updatePackingBagItem,
  usePackingBagItems,
  usePackingBags,
} from '@housekeeping/api';
import {
  bagItemLabel,
  bagItemsOf,
  findBagByName,
  formatPackingCount,
  groupProblem,
  MAX_PACKING_COUNT,
  packingGroupSuggestions,
  PER_DAY_STEP,
  perDaySwitchCount,
  validateBagName,
  type Id,
  type PackingBag,
} from '@housekeeping/core';
import { Button, Row, Sheet, Stack, SwitchRow, Text, TextField, toast } from '@housekeeping/ui';
import { useState } from 'react';

import { Stepper } from '@/features/chores/stepper';
import { confirmFirst, discardFirst } from '@/features/shell/confirm-dialog';
import { useOnlineOnly } from '@/features/shell/offline';

import { PackingGroupField } from './packing-group-field';
import { messageOf } from './packing-labels';

/**
 * "+ Neue Reisetasche" and ✎ "Umbenennen" (AC-007): the name is checked against the household's
 * bags before anything is sent. "Gibt es schon: Strand" offers "Öffnen" of that bag; an empty
 * name shows "Name fehlt" at the field and creates nothing.
 */
export function BagNameSheet(props: {
  /** The bag to rename; without it a new bag is created. */
  bag?: PackingBag;
  /** After creating (the new id) or renaming (the bag's id). */
  onSaved: (bagId: Id) => void;
  /** "Öffnen" of the bag that already has the name. */
  onOpenExisting: (bagId: Id) => void;
  onClose: () => void;
}) {
  const bags = usePackingBags();
  const online = useOnlineOnly();
  const [name, setName] = useState(props.bag?.name ?? '');
  const [error, setError] = useState<
    { message: string; existing?: PackingBag; taken?: string } | undefined
  >();
  // Spec 0180, REQ-009 (F8-07): a new bag opens once the server took it.
  const [saving, setSaving] = useState(false);
  // Refused by the server for a bag of another device: "Öffnen" once that bag is here too.
  const existing = error?.existing ?? (error?.taken ? findBagByName(error.taken, bags) : undefined);
  const renaming = props.bag !== undefined;
  const testID = renaming ? 'bag-rename-sheet' : 'bag-new-sheet';
  // Spec 0171, REQ-004 (TF-10): a typed name is not dropped without asking.
  const dirty = name.trim() !== (props.bag?.name ?? '').trim();
  const close = () => discardFirst(dirty, props.onClose);

  const submit = () => {
    if (online.disabled) return;
    const problem = validateBagName(name, bags, props.bag?.id);
    if (problem) {
      setError({
        message: problem.message,
        existing: problem.kind === 'taken' ? problem.existing : undefined,
      });
      return;
    }
    try {
      if (props.bag) {
        renamePackingBag(props.bag.id, name);
        props.onSaved(props.bag.id);
      } else {
        const { bagId, saved } = createPackingBagSaved({ name });
        setSaving(true);
        saved.then(
          () => props.onSaved(bagId),
          (caught: unknown) => {
            setSaving(false);
            setError({ message: messageOf(caught), taken: name });
          },
        );
      }
    } catch (caught) {
      setError({ message: messageOf(caught) });
    }
  };

  return (
    <Sheet
      visible
      size="s"
      title={renaming ? 'Reisetasche umbenennen' : 'Reisetasche anlegen'}
      onClose={close}
      testID={testID}
      actions={{
        primary: {
          label: renaming ? 'Speichern' : 'Anlegen',
          onPress: submit,
          disabled: online.disabled || saving,
          hint: online.hint,
          testID: `${testID}-save`,
        },
        // Kept for its testID, which the e2e smoke test taps.
        cancel: { label: 'Abbrechen', onPress: close, testID: `${testID}-cancel` },
      }}
    >
      <Stack gap={8}>
        <TextField
          label="Name"
          value={name}
          onChangeText={(value) => {
            setName(value);
            setError(undefined);
          }}
          placeholder="z. B. Strand"
          error={error?.message}
          hint={online.hint}
          editable={!online.disabled}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={submit}
          testID={`${testID}-name`}
        />
        {existing ? (
          <Row>
            <Button
              label="Öffnen"
              variant="link"
              icon="arrow-right"
              onPress={() => {
                props.onOpenExisting(existing.id);
              }}
              testID={`${testID}-open-existing`}
            />
          </Row>
        ) : null}
      </Stack>
    </Sheet>
  );
}

const countText = (count: number, perDay: boolean) =>
  count === 0 ? 'ohne Anzahl' : perDay ? `${formatPackingCount(count)} je Tag` : `${count}×`;

/**
 * A Packstück of a Reisetasche (AC-004): name, quantity (none or 1–99; with "je Tag" 0,25–99 in
 * quarters, spec 0153), "je Tag" and its group (spec 0163, REQ-001), saved with
 * "Speichern"; "Entfernen" with 5 s "Rückgängig". "Je Tag" needs a quantity, so switching it on
 * without one starts with 1 (spec, open question 3).
 */
export function BagItemSheet(props: { itemId: Id; onClose: () => void }) {
  const items = usePackingBagItems();
  const online = useOnlineOnly();
  const item = items.find((candidate) => candidate.id === props.itemId);
  const [name, setName] = useState(item?.name ?? '');
  const [count, setCount] = useState(item?.quantity ?? 0);
  const [perDay, setPerDay] = useState(item?.perDay ?? false);
  const [group, setGroup] = useState(item?.group ?? '');
  const [error, setError] = useState<string | undefined>();
  if (!item) return null;

  const groupError = groupProblem(group);
  // Spec 0174, REQ-001 (F6-04): what was typed or set asks before it goes.
  const dirty =
    name.trim() !== item.name.trim() ||
    count !== (item.quantity ?? 0) ||
    perDay !== (item.perDay ?? false) ||
    group.trim() !== (item.group ?? '').trim();
  const close = () => discardFirst(dirty, props.onClose);
  const save = () => {
    if (groupError) return;
    try {
      updatePackingBagItem(item.id, {
        name,
        quantity: count === 0 ? null : count,
        perDay,
        group,
      });
    } catch (caught) {
      setError(messageOf(caught));
      return;
    }
    props.onClose();
  };
  const remove = () =>
    confirmFirst({
      title: `„${item.name}“ entfernen?`,
      confirmLabel: 'Entfernen',
      onConfirm: () => {
        try {
          removePackingBagItem(item.id);
        } catch (caught) {
          return messageOf(caught);
        }
        props.onClose();
        toast.show({ message: `${item.name} entfernt` });
      },
      testID: 'confirm-remove-bag-item',
    });

  return (
    <Sheet
      visible
      size="m"
      title={bagItemLabel(item)}
      onClose={close}
      testID="bag-item-sheet"
      actions={{
        primary: {
          label: 'Speichern',
          onPress: save,
          disabled: online.disabled || groupError !== undefined,
          hint: online.hint,
          testID: 'bag-item-save',
        },
      }}
      footer={
        <Row gap={10}>
          <Button
            label="Entfernen"
            variant="ghost"
            icon="trash"
            disabled={online.disabled}
            hint={online.hint}
            onPress={remove}
            testID="bag-item-remove"
          />
        </Row>
      }
    >
      <Stack gap={16}>
        {online.hint ? (
          <Text variant="small" color="warn" testID="bag-item-hint">
            {online.hint}
          </Text>
        ) : null}
        <TextField
          label="Name"
          value={name}
          onChangeText={(value) => {
            setName(value);
            setError(undefined);
          }}
          error={error}
          editable={!online.disabled}
          returnKeyType="done"
          onSubmitEditing={save}
          testID="bag-item-name"
        />
        <Stack gap={6}>
          <Text variant="smallStrong" color="muted">
            Anzahl
          </Text>
          <Stepper
            value={count}
            min={perDay ? PER_DAY_STEP : 0}
            max={MAX_PACKING_COUNT}
            step={perDay ? PER_DAY_STEP : 1}
            onChange={(value) => {
              setCount(value);
              setError(undefined);
            }}
            format={(value) => countText(value, perDay)}
            label="Anzahl"
            testID="bag-item-count"
          />
        </Stack>
        <SwitchRow
          label="je Tag"
          description="Die Anzahl gilt für jeden Tag der Reise, z. B. 1 T-Shirt je Tag; 0,5 heißt jeden zweiten Tag, aufgerundet."
          value={perDay}
          disabled={online.disabled}
          onValueChange={(value) => {
            setPerDay(value);
            setCount(perDaySwitchCount(count, value));
            setError(undefined);
          }}
          testID="bag-item-per-day"
        />
        <PackingGroupField
          value={group}
          onChange={setGroup}
          error={groupError}
          suggestions={packingGroupSuggestions(bagItemsOf(item.bagId, items))}
          editable={!online.disabled}
          testID="bag-item-group"
        />
      </Stack>
    </Sheet>
  );
}
