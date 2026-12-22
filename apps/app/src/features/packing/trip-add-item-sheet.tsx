import { addPackingItem, usePackingBags } from '@housekeeping/api';
import { sourceBag, type PackingListBag } from '@housekeeping/core';
import { focusAfterChange, Sheet, Stack, SwitchRow, Text, TextField } from '@housekeeping/ui';
import { useRef, useState, type ComponentRef } from 'react';
import type { TextInput } from 'react-native';

import { discardFirst } from '@/features/shell/confirm-dialog';
import { useOnlineOnly } from '@/features/shell/offline';

import { messageOf } from './packing-labels';

/**
 * "+ Packstück" at a bag of the packing list (AC-031, AC-032): a name with an optional count
 * ("2 Badehose"), open at the end of the bag. While its Reisetasche exists, the switch also adds it
 * at the end of that template (decision 18); other packing lists stay as they are (D35). It stays
 * open for the next one, the field empty and focused, „Abbrechen“ then „Fertig“; Return in the
 * empty field closes it (spec 0156, REQ-009, R-19: packing lists are typed one after another).
 */
export function TripAddItemSheet(props: { listBag: PackingListBag; onClose: () => void }) {
  const online = useOnlineOnly();
  const bags = usePackingBags();
  const template = sourceBag(props.listBag, bags);
  const [text, setText] = useState('');
  const [alsoInBag, setAlsoInBag] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [added, setAdded] = useState<string[]>([]);
  const field = useRef<ComponentRef<typeof TextInput>>(null);

  const add = () => {
    if (online.disabled) return;
    if (text.trim() === '' && added.length > 0) {
      props.onClose();
      return;
    }
    try {
      const id = addPackingItem(props.listBag.id, text, {
        alsoInBag: template !== undefined && alsoInBag,
      });
      if (id === undefined) {
        setError('Name fehlt');
        return;
      }
    } catch (failure) {
      setError(messageOf(failure));
      return;
    }
    setAdded((before) => [...before, text.trim()]);
    setText('');
    setError(undefined);
  };
  // A tap on „Anlegen“ gives the cursor back to the field within the tap, so the iPhone's keyboard
  // stays (as at a Reisetasche, spec 0055, REQ-001).
  const save = () => focusAfterChange(add, () => field.current);
  // Spec 0174, REQ-001 (E6-02): a typed name is not dropped by a tap beside the window.
  const close = () => discardFirst(text.trim() !== '', props.onClose);

  return (
    <Sheet
      visible
      size="s"
      title="Packstück anlegen"
      onClose={close}
      testID="trip-add-item-sheet"
      actions={{
        cancel: {
          label: added.length > 0 ? 'Fertig' : 'Abbrechen',
          onPress: close,
          testID: 'trip-add-item-done',
        },
        primary: {
          label: 'Anlegen',
          icon: 'check',
          onPress: save,
          disabled: online.disabled,
          hint: online.hint,
          testID: 'trip-add-item-save',
        },
      }}
    >
      <Stack gap={12}>
        <TextField
          inputRef={field}
          label="Packstück"
          value={text}
          onChangeText={(value) => {
            setText(value);
            setError(undefined);
          }}
          placeholder="z. B. 2 Badehose oder Socken 1 je Tag"
          error={error}
          hint={online.hint}
          editable={!online.disabled}
          autoFocus
          returnKeyType="done"
          blurOnSubmit={false}
          onSubmitEditing={add}
          testID="trip-add-item-name"
        />
        {added.length > 0 ? (
          <Text variant="small" color="muted" testID="trip-add-item-added">
            {`Angelegt: ${added.join(', ')}`}
          </Text>
        ) : null}
        {template ? (
          <SwitchRow
            label={`Auch in der Reisetasche „${template.name}“ speichern`}
            value={alsoInBag}
            onValueChange={setAlsoInBag}
            disabled={online.disabled}
            testID="trip-add-item-also"
          />
        ) : null}
      </Stack>
    </Sheet>
  );
}
