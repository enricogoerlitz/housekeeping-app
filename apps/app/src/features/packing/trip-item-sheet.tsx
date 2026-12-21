import {
  removePackingItem,
  updatePackingItem,
  usePackingBagItems,
  usePackingBags,
  usePackingItems,
  usePackingListBags,
  useTrips,
} from '@housekeeping/api';
import {
  formatPackingCount,
  groupProblem,
  MAX_PACKING_COUNT,
  packingGroupSuggestions,
  PER_DAY_STEP,
  packingItemLabel,
  perDayDescription,
  perDaySwitchCount,
  sourceBag,
  tripDays,
  type Id,
} from '@housekeeping/core';
import { Button, Row, Sheet, Stack, SwitchRow, Text, TextField, toast } from '@housekeeping/ui';
import { useState } from 'react';

import { Stepper } from '@/features/chores/stepper';
import { confirmFirst, discardFirst } from '@/features/shell/confirm-dialog';
import { useOnlineOnly } from '@/features/shell/offline';

import { PackingGroupField } from './packing-group-field';
import { messageOf } from './packing-labels';

const countText = (count: number, perDay: boolean) =>
  count === 0 ? 'ohne Anzahl' : perDay ? `${formatPackingCount(count)} je Tag` : `${count}×`;

/**
 * A Packstück of the packing list (spec 0022, REQ-009, AC-028 to AC-030): "Name", "Anzahl" (none
 * or 1–99; with "je Tag" 0,25–99 in quarters and the rounded total below, spec 0153), "je Tag"
 * with the trip's duration, "Entfernen", "Speichern"; it stays packed. From an
 * existing Reisetasche the switch "Auch in der Reisetasche „Strand“ ändern" changes the template
 * too, one added by hand "… speichern" adds it there. "Gruppe" with the groups of this bag of the
 * packing list (spec 0163, REQ-008). Online only; packing goes on offline.
 */
export function TripItemSheet(props: { itemId: Id; onClose: () => void }) {
  const online = useOnlineOnly();
  const items = usePackingItems();
  const listBags = usePackingListBags();
  const trips = useTrips();
  const bags = usePackingBags();
  const bagItems = usePackingBagItems();
  const item = items.find((candidate) => candidate.id === props.itemId);
  const listBag = listBags.find((candidate) => candidate.id === item?.listBagId);
  const trip = trips.find((candidate) => candidate.id === listBag?.tripId);
  const [name, setName] = useState(item?.name ?? '');
  const [count, setCount] = useState(item?.perDay ?? item?.quantity ?? 0);
  const [perDay, setPerDay] = useState(item?.perDay !== undefined);
  const [alsoInBag, setAlsoInBag] = useState(false);
  const [group, setGroup] = useState(item?.group ?? '');
  const [error, setError] = useState<string | undefined>();
  if (!item || !listBag || !trip) return null;

  const groupError = groupProblem(group);
  // Spec 0174, REQ-001: what was typed or set asks before it goes.
  const dirty =
    name.trim() !== item.name.trim() ||
    count !== (item.perDay ?? item.quantity ?? 0) ||
    perDay !== (item.perDay !== undefined) ||
    alsoInBag ||
    group.trim() !== (item.group ?? '').trim();

  const template = sourceBag(listBag, bags);
  const linked =
    item.bagItemId !== undefined && bagItems.some((candidate) => candidate.id === item.bagItemId);
  const days = tripDays(trip.from, trip.to);

  const save = () => {
    if (online.disabled || groupError) return;
    try {
      updatePackingItem(item.id, {
        name,
        count: count === 0 ? undefined : count,
        perDay,
        group,
        alsoInBag: template !== undefined && alsoInBag,
      });
    } catch (caught) {
      setError(messageOf(caught));
      return;
    }
    props.onClose();
  };
  const remove = () => {
    if (online.disabled) return;
    confirmFirst({
      title: `„${item.name}“ entfernen?`,
      confirmLabel: 'Entfernen',
      onConfirm: () => {
        try {
          removePackingItem(item.id);
        } catch (caught) {
          return messageOf(caught);
        }
        props.onClose();
        toast.show({ message: `${item.name} entfernt` });
      },
      testID: 'confirm-remove-packing-item',
    });
  };

  return (
    <Sheet
      visible
      size="m"
      title={packingItemLabel(item)}
      onClose={() => discardFirst(dirty, props.onClose)}
      testID="trip-item-sheet"
      actions={{
        primary: {
          label: 'Speichern',
          onPress: save,
          disabled: online.disabled || groupError !== undefined,
          hint: online.hint,
          testID: 'trip-item-save',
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
            testID="trip-item-remove"
          />
        </Row>
      }
    >
      <Stack gap={16}>
        {online.hint ? (
          <Text variant="small" color="warn" testID="trip-item-hint">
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
          testID="trip-item-name"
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
            testID="trip-item-count"
          />
        </Stack>
        <SwitchRow
          label="je Tag"
          description={
            perDay
              ? perDayDescription(days, count)
              : `Die Anzahl gilt für jeden der ${days} Tage der Reise.`
          }
          value={perDay}
          disabled={online.disabled}
          onValueChange={(value) => {
            setPerDay(value);
            setCount(perDaySwitchCount(count, value));
            setError(undefined);
          }}
          testID="trip-item-per-day"
        />
        <PackingGroupField
          value={group}
          onChange={setGroup}
          error={groupError}
          suggestions={packingGroupSuggestions(
            items.filter((candidate) => candidate.listBagId === listBag.id),
          )}
          editable={!online.disabled}
          testID="trip-item-group"
        />
        {template ? (
          <SwitchRow
            label={
              linked
                ? `Auch in der Reisetasche „${template.name}“ ändern`
                : `Auch in der Reisetasche „${template.name}“ speichern`
            }
            value={alsoInBag}
            onValueChange={setAlsoInBag}
            disabled={online.disabled}
            testID="trip-item-also"
          />
        ) : null}
      </Stack>
    </Sheet>
  );
}
