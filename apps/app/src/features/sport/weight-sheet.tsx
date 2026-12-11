import {
  addWeightEntry,
  deleteWeightEntry,
  updateWeightEntry,
  useCurrentMemberId,
  useToday,
  useWeightEntries,
} from '@housekeeping/api';
import {
  BODY_FAT_LIMITS,
  checkNumber,
  FORMER_MEMBER,
  formatDecimal,
  WAIST_LIMITS,
  weightEntryText,
  WEIGHT_LIMITS,
  type Id,
  type ISODate,
} from '@housekeeping/core';
import { Button, GroupLabel, Sheet, Stack, Text, TextField, toast } from '@housekeeping/ui';
import { useState } from 'react';

import { DateChips } from '@/features/chores/date-chips';
import { confirmFirst, discardFirst } from '@/features/shell/confirm-dialog';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { undoAction, useOnlineOnly } from '@/features/shell/offline';

const shown = (value: number | undefined) => (value === undefined ? '' : formatDecimal(value));

/**
 * „Gewicht eintragen“ (spec 0133, REQ-003): Datum, Gewicht, optional Körperfett and Bauchumfang;
 * opened from „Körper“ and from „Gewicht nachtragen?“ behind the bell (REQ-006). An own entry is
 * changed and deleted with „Rückgängig“; another person's opens read-only; a former member's has
 * only „Eintrag löschen“, after a question (REQ-008). Online only (rule 4).
 */
export function WeightSheet(props: { entryId?: Id; onClose: () => void; testID?: string }) {
  const entries = useWeightEntries();
  const me = useCurrentMemberId();
  const today = useToday();
  const online = useOnlineOnly();
  const existing = entries.find((entry) => entry.id === props.entryId);
  const own = existing === undefined || existing.memberId === me;
  const former = existing !== undefined && existing.memberId === null;
  const [date, setDate] = useState<ISODate>(existing?.date ?? today);
  const [weight, setWeight] = useState(shown(existing?.weightKg));
  const [bodyFat, setBodyFat] = useState(shown(existing?.bodyFatPct));
  const [waist, setWaist] = useState(shown(existing?.waistCm));
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const weightCheck = checkNumber(weight, WEIGHT_LIMITS);
  const fatCheck = checkNumber(bodyFat, BODY_FAT_LIMITS);
  const waistCheck = checkNumber(waist, WAIST_LIMITS);
  const valid =
    weightCheck.value !== undefined && fatCheck.error === undefined && !waistCheck.error;
  const canSave = own && valid && !online.disabled;

  const change = (set: (value: string) => void) => (value: string) => {
    set(value.replace(/[^\d.,]/g, ''));
    setDirty(true);
    setError(undefined);
  };

  const save = () => {
    if (!canSave || weightCheck.value === undefined) return;
    const draft = {
      date,
      weightKg: weightCheck.value,
      bodyFatPct: fatCheck.value,
      waistCm: waistCheck.value,
    };
    try {
      if (existing) updateWeightEntry(existing.id, draft);
      else addWeightEntry(draft);
    } catch (caught) {
      setError(errorMessage(caught, FAILED_MESSAGE));
      return;
    }
    toast.show({ message: existing ? 'Gewicht gespeichert' : 'Gewicht eingetragen' });
    props.onClose();
  };

  const removeNow = () => {
    if (!existing) return undefined;
    let undo: (() => void) | undefined;
    try {
      undo = deleteWeightEntry(existing.id);
    } catch (caught) {
      return errorMessage(caught, FAILED_MESSAGE);
    }
    props.onClose();
    toast.show(
      undo
        ? { message: 'Gewicht gelöscht', actionLabel: 'Rückgängig', onAction: undoAction(undo) }
        : { message: 'Gewicht gelöscht' },
    );
    return undefined;
  };

  const remove = () => {
    if (!existing) return;
    if (!former) {
      const problem = removeNow();
      if (problem) setError(problem);
      return;
    }
    confirmFirst({
      title: 'Eintrag löschen?',
      message: `${FORMER_MEMBER} · ${weightEntryText(existing)}. Das lässt sich nicht rückgängig machen.`,
      confirmLabel: 'Löschen',
      testID: 'weight-delete-confirm',
      onConfirm: removeNow,
    });
  };

  const readOnly = !own;
  const title = readOnly ? 'Gewicht' : existing ? 'Gewicht bearbeiten' : 'Gewicht eintragen';
  return (
    <Sheet
      visible
      size="s"
      title={title}
      onClose={() => discardFirst(dirty, props.onClose, 'weight-discard')}
      actions={
        readOnly
          ? undefined
          : {
              primary: {
                label: existing ? 'Speichern' : 'Eintragen',
                onPress: save,
                disabled: !canSave,
                hint:
                  online.hint ??
                  (weightCheck.value === undefined ? 'Trag dein Gewicht ein' : undefined),
                testID: 'weight-save',
              },
            }
      }
      testID={props.testID ?? 'weight-sheet'}
    >
      <Stack gap={18}>
        {online.hint ? (
          <Text variant="small" color="warn" testID="weight-offline">
            {online.hint}
          </Text>
        ) : null}
        {readOnly ? (
          <Text color="muted" testID="weight-read-only">
            {former
              ? `${FORMER_MEMBER} – der Eintrag lässt sich nur noch löschen.`
              : 'Nur die Person selbst kann ihr Gewicht ändern.'}
          </Text>
        ) : null}
        <TextField
          label="Gewicht in kg"
          placeholder="z. B. 82,4"
          value={weight}
          onChangeText={change(setWeight)}
          keyboardType="decimal-pad"
          maxLength={6}
          editable={!readOnly}
          error={weight === '' ? undefined : weightCheck.error}
          testID="weight-kg"
        />
        <Stack gap={8}>
          <GroupLabel>Datum</GroupLabel>
          <DateChips
            today={today}
            past
            days={7}
            max={today}
            value={date}
            onChange={(value) => {
              setDate(value ?? today);
              setDirty(true);
            }}
            disabled={readOnly}
            testIDPrefix="weight-date"
          />
        </Stack>
        <TextField
          label="Körperfett in % (optional)"
          placeholder="z. B. 18"
          value={bodyFat}
          onChangeText={change(setBodyFat)}
          keyboardType="decimal-pad"
          maxLength={5}
          editable={!readOnly}
          error={fatCheck.error}
          testID="weight-fat"
        />
        <TextField
          label="Bauchumfang in cm (optional)"
          placeholder="z. B. 90"
          value={waist}
          onChangeText={change(setWaist)}
          keyboardType="decimal-pad"
          maxLength={6}
          editable={!readOnly}
          error={waistCheck.error}
          testID="weight-waist"
        />
        {error ? (
          <Text variant="small" color="warn" testID="weight-error">
            {error}
          </Text>
        ) : null}
        {existing && (own || former) ? (
          <Button
            label="Eintrag löschen"
            icon="trash"
            variant="link"
            quiet
            disabled={online.disabled}
            hint={online.hint}
            onPress={remove}
            testID="weight-delete"
          />
        ) : null}
      </Stack>
    </Sheet>
  );
}
