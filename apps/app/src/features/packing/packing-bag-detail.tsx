import {
  addPackingBagItem,
  deletePackingBag,
  duplicatePackingBag,
  movePackingBagItem,
  removePackingBagGroup,
  renamePackingBagGroup,
  setPackingBagMember,
  useMembers,
  usePackingBagItems,
  usePackingBags,
} from '@housekeeping/api';
import {
  bagFullProblem,
  bagGroupItems,
  bagItemLabel,
  bagItemsOf,
  bagSummary,
  copyName,
  groupIngredients,
  groupName,
  groupPath,
  groupProblem,
  MAX_GROUP_LEVELS,
  packingLineProblem,
  packingNameSuggestions,
  parsePackingLine,
  renameBagGroupProblem,
  type Id,
  type PackingBagItem,
} from '@housekeeping/core';
import {
  Button,
  ChoiceChips,
  Chip,
  EmptyState,
  focusAfterChange,
  IconButton,
  Menu,
  ReorderList,
  Screen,
  ScreenHeader,
  ScrollRow,
  Section,
  Stack,
  Text,
  TextField,
  toast,
  openKeyboardNow,
  revealInScrollParent,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { View, type TextInput } from 'react-native';

import { IngredientGroupTree, useGroupFolding } from '@/features/recipes/ingredient-group-tree';
import { TextSheet } from '@/features/recipes/sections/text-sheet';
import { confirmFirst } from '@/features/shell/confirm-dialog';
import { useOnlineOnly } from '@/features/shell/offline';
import { useAddressedId } from '@/lib/addressed';
import { useOriginBack, usePageParams } from '@/lib/url-state';

import { TripWindowHost } from '@/features/trips/trip-window';

import { BagDeviationHints, UpcomingPackingLists } from './bag-trips';
import { BagItemSheet, BagNameSheet } from './packing-bag-sheets';
import {
  BAG_ITEM_ORDER_LABELS,
  FOR_EVERYONE,
  FOR_EVERYONE_LABEL,
  messageOf,
  PACKING_GROUP_HINT,
} from './packing-labels';

type BagAction = 'duplicate' | 'delete';
type GroupAction = 'add' | 'rename' | 'subgroup' | 'remove';
type GroupSheet = { kind: 'add' | 'rename' | 'subgroup'; group: string };

/**
 * ✎ "Umbenennen" and ⋯ "Duplizieren" (AC-008) / "Löschen" with 5 s "Rückgängig" (AC-009) of a
 * Reisetasche. In the page header on phones, next to the bag's name on wide screens.
 */
function BagActions(props: {
  bagId: Id;
  /** Shows another bag: the copy, or the one that already has the typed name. */
  onOpen: (bagId: Id) => void;
  onDeleted: () => void;
}) {
  const bags = usePackingBags();
  const online = useOnlineOnly();
  const [renaming, setRenaming] = useState(false);
  const bag = bags.find((candidate) => candidate.id === props.bagId);
  if (!bag) return null;

  const onAction = (action: BagAction) => {
    if (action === 'duplicate') {
      const name = copyName(bag.name, bags);
      let copyId: Id;
      try {
        copyId = duplicatePackingBag(bag.id);
      } catch (caught) {
        toast.show({ message: messageOf(caught) });
        return;
      }
      props.onOpen(copyId);
      toast.show({ message: `„${name}“ angelegt` });
      return;
    }
    confirmFirst({
      title: `„${bag.name}“ löschen?`,
      confirmLabel: 'Löschen',
      onConfirm: () => {
        try {
          deletePackingBag(bag.id);
        } catch (caught) {
          return messageOf(caught);
        }
        props.onDeleted();
        toast.show({ message: `„${bag.name}“ gelöscht` });
      },
      testID: 'confirm-delete-bag',
    });
  };

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <IconButton
        icon="pencil"
        label="Reisetasche umbenennen"
        disabled={online.disabled}
        hint={online.hint}
        onPress={() => {
          // The keyboard opens with the tap, the window does not wait for it (Nachklick 27.11., B-01).
          openKeyboardNow();
          setRenaming(true);
        }}
        testID="bag-rename"
      />
      <Menu<BagAction>
        trigger="icon"
        icon="ellipsis"
        label="Mehr"
        accessibilityLabel={`Mehr zu ${bag.name}`}
        onChange={onAction}
        options={[
          {
            value: 'duplicate',
            label: 'Duplizieren',
            disabled: online.disabled,
            hint: online.hint,
          },
          { value: 'delete', label: 'Löschen', disabled: online.disabled, hint: online.hint },
        ]}
        testID="bag-menu"
      />
      {renaming ? (
        <BagNameSheet
          bag={bag}
          onSaved={() => setRenaming(false)}
          onOpenExisting={(bagId) => {
            setRenaming(false);
            props.onOpen(bagId);
          }}
          onClose={() => setRenaming(false)}
        />
      ) : null}
    </View>
  );
}

/**
 * The line under the Packstücke (AC-003, AC-005): "2 Badehose" + Enter adds "Badehose 2×" and
 * leaves the field empty and focused; an empty line adds nothing. While typing, names from the
 * household's other bags come as chips; a chip adds that name with the typed quantity.
 */
function BagItemInput(props: { bagId: Id }) {
  const items = usePackingBagItems();
  const online = useOnlineOnly();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | undefined>();
  // A tap on "+" or a chip gives the cursor back to the same field within the tap, so the keyboard
  // stays open on the iPhone (code review 03.12.; spec 0055, REQ-001).
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  // Spec 0175, AC-014 (E6-05): the new Packstück makes the list longer above the field, which
  // went half behind the keyboard; once the row is laid out, the field is put back in view.
  const count = items.length;
  useLayoutEffect(() => {
    const input = field.current as unknown;
    if (typeof document === 'undefined' || input !== document.activeElement) return;
    if (!(input instanceof HTMLElement)) return;
    revealInScrollParent(input.closest('[data-field-group]') ?? input, { align: 'nearest' });
  }, [count]);

  const line = parsePackingLine(text);
  const suggestions = line ? packingNameSuggestions(line.name, props.bagId, items) : [];

  const save = (value: string) => {
    try {
      addPackingBagItem(props.bagId, value);
    } catch (caught) {
      setError(messageOf(caught));
      return;
    }
    setText('');
    setError(undefined);
  };
  const add = (value: string, refocus: boolean) => {
    if (online.disabled) return;
    if (refocus)
      focusAfterChange(
        () => save(value),
        () => field.current,
      );
    else save(value);
  };

  return (
    <Stack gap={8}>
      <TextField
        inputRef={field}
        value={text}
        onChangeText={(value) => {
          setText(value);
          setError(undefined);
        }}
        placeholder="Packstück, z. B. 2 Badehose"
        accessibilityLabel="Packstück hinzufügen"
        returnKeyType="done"
        blurOnSubmit={false}
        onSubmitEditing={() => add(text, false)}
        editable={!online.disabled}
        error={error}
        testID="bag-item-input"
        right={
          text.trim() ? (
            <IconButton
              icon="plus"
              label="Hinzufügen"
              disabled={online.disabled}
              hint={online.hint}
              onPress={() => add(text, true)}
              testID="bag-item-add"
            />
          ) : undefined
        }
      />
      {suggestions.length > 0 && !online.disabled ? (
        <ScrollRow testID="bag-item-suggestions">
          {suggestions.map((name) => (
            <Chip
              key={name}
              label={name}
              icon="plus"
              accessibilityLabel={`${name} hinzufügen`}
              onPress={() => add(line?.quantity ? `${line.quantity} ${name}` : name, true)}
              testID={`bag-item-suggestion-${name}`}
            />
          ))}
        </ScrollRow>
      ) : null}
    </Stack>
  );
}

/**
 * The windows of ⋯ at a group (spec 0163, REQ-003): "Packstück hinzufügen" into the group,
 * "Umbenennen" with its subgroups, "Untergruppe hinzufügen" (then its first Packstück). The text is
 * checked before anything is sent; the call itself needs the network.
 */
function BagGroupSheets(props: {
  bagId: Id;
  items: readonly PackingBagItem[];
  sheet: GroupSheet;
  onSheet: (sheet: GroupSheet | undefined) => void;
  write: (action: () => void) => void;
}) {
  const { sheet, items } = props;
  const close = () => props.onSheet(undefined);
  if (sheet.kind === 'add') {
    return (
      <TextSheet
        key={`add-${sheet.group}`}
        title={`Packstück in „${groupName(sheet.group)}“`}
        label="Packstück"
        placeholder="z. B. 2 Badehose"
        initial=""
        check={(text) => {
          const line = parsePackingLine(text);
          if (!line) return 'Name fehlt';
          return packingLineProblem(line) ?? bagFullProblem(items.length);
        }}
        onApply={(text) => {
          props.write(() => addPackingBagItem(props.bagId, text, sheet.group));
          close();
        }}
        onClose={close}
        testID="bag-group-add-sheet"
      />
    );
  }
  if (sheet.kind === 'rename') {
    return (
      <TextSheet
        title="Gruppe umbenennen"
        label="Name"
        placeholder="z. B. Kleidung"
        initial={sheet.group}
        hint={PACKING_GROUP_HINT}
        check={(name) => renameBagGroupProblem(items, sheet.group, name)}
        onApply={(name) => {
          props.write(() => renamePackingBagGroup(props.bagId, sheet.group, name));
          close();
        }}
        onClose={close}
        testID="bag-group-rename-sheet"
      />
    );
  }
  // A group is there through its Packstücke, so the first one follows at once (as in recipes).
  return (
    <TextSheet
      title={`Untergruppe in „${groupName(sheet.group)}“`}
      label="Name"
      placeholder="z. B. Warm"
      hint="Danach legst du das erste Packstück an."
      continues
      initial=""
      check={(name) =>
        groupPath(name) === '' ? 'Name fehlt' : groupProblem(`${sheet.group}/${name}`)
      }
      onApply={(name) => {
        openKeyboardNow();
        props.onSheet({ kind: 'add', group: groupPath(`${sheet.group}/${name}`) });
      }}
      onClose={close}
      testID="bag-group-subgroup-sheet"
    />
  );
}

/**
 * One Reisetasche (REQ-001): "für" as chips, its Packstücke to drag or move with the arrows
 * (AC-006), a tap on a Packstück for quantity, "je Tag" and group (AC-004), the input line below.
 * Packstücke with a group stand in foldable groups with a ⋯ each, after those without (spec 0163,
 * REQ-002, REQ-003); a Packstück moves within its group (REQ-004). On phones a page of its own, on
 * wide screens the right column of "Reisetaschen" with the name and the actions. Reading works
 * offline; every change needs the network.
 */
export function PackingBagPanel(props: {
  bagId: Id;
  showTitle: boolean;
  onOpen: (bagId: Id) => void;
  onDeleted: () => void;
}) {
  const bags = usePackingBags();
  const allItems = usePackingBagItems();
  const members = useMembers();
  const online = useOnlineOnly();
  const [error, setError] = useState<string | undefined>();
  const [editingId, setEditingId] = useState<Id | undefined>();
  const [groupSheet, setGroupSheet] = useState<GroupSheet | undefined>();
  const folding = useGroupFolding(props.bagId);
  const bag = bags.find((candidate) => candidate.id === props.bagId);
  if (!bag) return null;

  const items = bagItemsOf(bag.id, allItems);
  const write = (action: () => void) => {
    if (online.disabled) return;
    try {
      action();
      setError(undefined);
    } catch (caught) {
      setError(messageOf(caught));
    }
  };
  // Spec 0163, AC-012: the group with the Packstücke of all its levels, after asking.
  const removeGroup = (group: string) => {
    if (online.disabled) return;
    const count = bagGroupItems(items, group).length;
    confirmFirst({
      title: `${bagSummary(count)} löschen?`,
      message: `Die Gruppe „${group}“ mit allem, was darin ist.`,
      confirmLabel: 'Löschen',
      onConfirm: () => {
        try {
          removePackingBagGroup(bag.id, group);
        } catch (caught) {
          return messageOf(caught);
        }
        toast.show({ message: `${groupName(group)} gelöscht` });
      },
      testID: 'confirm-remove-bag-group',
    });
  };

  return (
    <View testID="bag-detail" style={{ gap: 4 }}>
      {props.showTitle ? (
        <View
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}
          testID="bag-detail-head"
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            {/* Beside the list under the page's title: level 2 (spec 0205, REQ-003, Y12-03). */}
            <Text variant="title" heading level={2} numberOfLines={2} testID="bag-detail-title">
              {bag.name}
            </Text>
          </View>
          <BagActions bagId={bag.id} onOpen={props.onOpen} onDeleted={props.onDeleted} />
        </View>
      ) : null}
      {online.hint || error ? (
        <Text variant="small" color="warn" style={{ marginBottom: 10 }} testID="bag-detail-hint">
          {error ?? online.hint}
        </Text>
      ) : null}
      <BagDeviationHints bagId={bag.id} />

      <Section title="Für">
        <ChoiceChips<string>
          label="Für"
          value={bag.memberId ?? FOR_EVERYONE}
          onChange={(value) =>
            write(() => setPackingBagMember(bag.id, value === FOR_EVERYONE ? undefined : value))
          }
          options={[
            { value: FOR_EVERYONE, label: FOR_EVERYONE_LABEL },
            ...members.map((member) => ({ value: member.id, label: member.name })),
          ]}
          disabled={online.disabled}
          hint={online.hint}
          testID="bag-for"
        />
      </Section>

      <Section title="Packstücke" meta={bagSummary(items.length)}>
        <Stack gap={12}>
          {items.length === 0 ? (
            <Text color="muted" testID="bag-items-empty">
              Noch keine Packstücke. Tipp unten eins ein, z. B. „2 Badehose“, und drück Enter.
            </Text>
          ) : (
            <View>
              <IngredientGroupTree
                groups={groupIngredients(items)}
                folding={folding}
                countLabel={bagSummary}
                testID={(group) => `bag-group-${group}`}
                action={(group, level) => (
                  <Menu<GroupAction>
                    trigger="icon"
                    icon="ellipsis"
                    label="Mehr"
                    accessibilityLabel={`Mehr zu Gruppe ${group}`}
                    onChange={(action) => {
                      if (action === 'remove') {
                        removeGroup(group);
                        return;
                      }
                      openKeyboardNow();
                      setGroupSheet({ kind: action, group });
                    }}
                    options={[
                      {
                        value: 'add',
                        label: 'Packstück hinzufügen',
                        disabled: online.disabled,
                        hint: online.hint,
                      },
                      {
                        value: 'rename',
                        label: 'Umbenennen',
                        disabled: online.disabled,
                        hint: online.hint,
                      },
                      {
                        value: 'subgroup',
                        label: 'Untergruppe hinzufügen',
                        disabled: online.disabled || level === MAX_GROUP_LEVELS,
                        hint:
                          online.hint ??
                          (level === MAX_GROUP_LEVELS ? 'Höchstens drei Ebenen' : undefined),
                      },
                      {
                        value: 'remove',
                        label: 'Gruppe löschen',
                        disabled: online.disabled,
                        hint: online.hint,
                      },
                    ]}
                    testID={`bag-group-menu-${group}`}
                  />
                )}
              >
                {(part) => (
                  <ReorderList
                    items={part.items.map((item) => ({ key: item.id, name: bagItemLabel(item) }))}
                    // Spec 0163, REQ-004: the index counts within the group.
                    onMove={(itemId, toIndex) => write(() => movePackingBagItem(itemId, toIndex))}
                    labels={BAG_ITEM_ORDER_LABELS}
                    disabled={online.disabled}
                    disabledHint={online.hint}
                    // The whole row opens quantity and "je Tag"; its name says "… bearbeiten" (AC-004).
                    onPress={setEditingId}
                    testID="bag-item"
                  />
                )}
              </IngredientGroupTree>
            </View>
          )}
          <BagItemInput key={bag.id} bagId={bag.id} />
        </Stack>
      </Section>

      <UpcomingPackingLists bagId={bag.id} />

      {editingId ? (
        <BagItemSheet key={editingId} itemId={editingId} onClose={() => setEditingId(undefined)} />
      ) : null}
      {groupSheet ? (
        <BagGroupSheets
          bagId={bag.id}
          items={items}
          sheet={groupSheet}
          onSheet={setGroupSheet}
          write={write}
        />
      ) : null}
    </View>
  );
}

/** A Reisetasche as a page of its own (phones; or opened directly by its address). */
export function PackingBagScreen() {
  const { params } = usePageParams('reisetasche');
  const bags = usePackingBags();
  const router = useRouter();
  // To the bags, also when the bag was opened directly (spec 0005, AC-004); with `von` to that
  // section (spec 0019, REQ-006).
  const origin = useOriginBack(params.von, 'verwalten', {
    label: 'Reisetaschen',
    href: '/reisetaschen',
  });
  const back = origin.back;
  const open = (bagId: Id) =>
    router.replace({ pathname: '/reisetasche/[id]', params: { id: bagId } });

  // Only a uuid of an own household reaches the lookup; anything else shows "gibt es nicht mehr".
  const found = useAddressedId('packingBags', params.id);
  const bag = found === 'shown' ? bags.find((candidate) => candidate.id === params.id) : undefined;
  return (
    <Screen
      testID="bag-screen"
      clearFab={false}
      header={
        <ScreenHeader
          title={bag?.name ?? 'Reisetasche'}
          backLabel={origin.label}
          onBack={back}
          right={bag ? <BagActions bagId={bag.id} onOpen={open} onDeleted={back} /> : undefined}
          testID="bag-screen-title"
        />
      }
    >
      {bag ? (
        <PackingBagPanel bagId={bag.id} showTitle={false} onOpen={open} onDeleted={back} />
      ) : (
        <EmptyState
          icon="luggage"
          title="Diese Reisetasche gibt es nicht mehr"
          text="Vielleicht wurde sie gelöscht."
          testID="bag-not-found"
        >
          <Button label="Zu den Reisetaschen" variant="secondary" onPress={back} />
        </EmptyState>
      )}
      <TripWindowHost page="reisetaschen" atPackingList />
    </Screen>
  );
}
