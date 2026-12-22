import {
  createTrip,
  useCurrentMember,
  useMembers,
  usePackingBagItems,
  usePackingBags,
  useToday,
} from '@housekeeping/api';
import {
  tripKindLabel,
  tripNoOneHint,
  tripWhoHint,
  formatPickerDate,
  monthTitle,
  openRangeField,
  pickRangeDate,
  planPackingList,
  saveLabel,
  startOfMonth,
  validateTripDraft,
  weekdayHeads,
  type Id,
  type ISODate,
  type RangePick,
  type TripKind,
} from '@housekeeping/core';
import {
  Chip,
  ChoiceChips,
  MonthCalendar,
  Sheet,
  Stack,
  SwitchRow,
  Text,
  TextField,
  toast,
  useTheme,
  expandableA11y,
  type ChoiceOption,
} from '@housekeeping/ui';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { discardFirst } from '@/features/shell/confirm-dialog';
import { messageOf } from '@/features/packing/packing-labels';
import { useOnlineOnly } from '@/features/shell/offline';

import { DraftProblems } from '@/features/ai-agent/draft-problems';

import { TripBagChips } from './trip-bag-chips';
import { useMovedChoresText } from './use-moved-chores';

export interface TripFieldValues {
  who: Id[];
  range: RangePick;
  note: string;
  /** "Entwurf" (spec 0030, REQ-004). */
  draft: boolean;
  kind: TripKind;
}

/** "Reise" (away) or "Urlaub" (off, but at home) (spec 0080, REQ-001); "Reise" comes first. */
const KIND_OPTIONS: ChoiceOption<TripKind>[] = [
  { value: 'trip', label: tripKindLabel('trip'), detail: 'ihr seid weg' },
  { value: 'holiday', label: tripKindLabel('holiday'), detail: 'frei, aber zu Hause' },
];

/**
 * What an entry does, under "Wer?" when creating one (spec 0026, REQ-015; spec 0030, REQ-008: a
 * trip changes nothing about eating; spec 0080, REQ-002: a holiday changes nothing at all).
 */
const EFFECT_NOTE: Record<TripKind, string> = {
  trip: 'Wer weg ist, bekommt keine Nachrichten und wird bei Aufgaben übersprungen. Was niemand erledigen kann, wartet bis danach.',
  holiday: 'Steht nur im Kalender: Aufgaben und Nachrichten bleiben, wie sie sind.',
};

/** Under the switch "Entwurf" (spec 0030, REQ-004). */
const DRAFT_NOTE = 'Noch in Planung: wirkt erst, wenn du den Entwurf ausschaltest.';

/**
 * The fields of a trip (spec 0022, REQ-001, REQ-003): "Reise" or "Urlaub", "Wer?" with the hint, "Von", "Bis" with the
 * month calendar, "Notiz" and "Entwurf" (spec 0030, REQ-004). `disabled` greys them out offline
 * (AC-015; spec 0030, AC-016). `effectNote`: what the kind does, when creating one (spec 0026,
 * REQ-015) and when changing the kind of an entry.
 */
export function TripFields(props: {
  value: TripFieldValues;
  onChange: (value: TripFieldValues) => void;
  disabled?: boolean;
  hint?: string;
  focusNote?: boolean;
  effectNote?: boolean;
}) {
  const members = useMembers();
  const today = useToday();
  const { who, range, note, kind } = props.value;
  const [month, setMonth] = useState<ISODate>(startOfMonth(range.from));
  const problems = validateTripDraft({ memberIds: who, from: range.from, to: range.to });
  // While "Bis" is being chosen right after "Von", the old "Bis" is not a mistake yet (AC-042).
  const showToError = problems.toBeforeFrom && range.editing !== 'to';
  const set = (patch: Partial<TripFieldValues>) => props.onChange({ ...props.value, ...patch });
  const toggle = (id: string) =>
    set({ who: who.includes(id) ? who.filter((candidate) => candidate !== id) : [...who, id] });
  const openField = (field: 'from' | 'to') => {
    if (props.disabled) return;
    if (range.editing === field) {
      set({ range: { ...range, editing: null } });
      return;
    }
    set({ range: openRangeField(range, field) });
    setMonth(startOfMonth(range[field]));
  };

  return (
    <Stack gap={18}>
      {/* Spec 0192, REQ-009 (O11-06): why everything below is grey, at the top. */}
      {props.disabled && props.hint ? (
        <Text variant="small" color="warn" testID="trip-fields-hint">
          {props.hint}
        </Text>
      ) : null}
      <ChoiceChips<TripKind>
        label="Art"
        options={KIND_OPTIONS}
        value={kind}
        onChange={(next) => set({ kind: next })}
        disabled={props.disabled}
        hint={props.hint}
        testID="trip-kind"
      />
      <Stack gap={8}>
        <Text variant="smallStrong">Wer?</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {members.map((member) => (
            <Chip
              key={member.id}
              label={member.name}
              selected={who.includes(member.id)}
              disabled={props.disabled}
              hint={props.hint}
              onPress={() => toggle(member.id)}
              testID={`trip-member-${member.id}`}
            />
          ))}
        </View>
        <Text variant="caption" color="muted" testID="trip-who-hint">
          {tripWhoHint(who, members, kind)}
        </Text>
        {props.effectNote ? (
          <Text variant="caption" color="muted" testID="trip-effect-note">
            {EFFECT_NOTE[kind]}
          </Text>
        ) : null}
      </Stack>
      <Stack gap={8}>
        <DateField
          label="Von"
          value={range.from}
          open={range.editing === 'from'}
          disabled={props.disabled}
          onPress={() => openField('from')}
          testID="trip-from"
        />
        <DateField
          label="Bis"
          value={range.to}
          open={range.editing === 'to'}
          disabled={props.disabled}
          onPress={() => openField('to')}
          error={showToError ? '„Bis“ liegt vor „Von“' : undefined}
          testID="trip-to"
        />
        {range.editing ? (
          <RangeCalendar
            month={month}
            range={range}
            today={today}
            onMonth={setMonth}
            onPick={(date) => set({ range: pickRangeDate(range, date) })}
          />
        ) : null}
      </Stack>
      <TextField
        // Spec 0196, REQ-012: it is the trip's title in the calendar (stored as its note).
        label="Titel (optional)"
        placeholder={kind === 'holiday' ? 'z. B. Renovieren' : 'z. B. Mallorca'}
        value={note}
        onChangeText={(value) => set({ note: value })}
        autoFocus={props.focusNote}
        editable={!props.disabled}
        testID="trip-note"
      />
      <SwitchRow
        label="Entwurf"
        description={DRAFT_NOTE}
        value={props.value.draft}
        onValueChange={(draft) => set({ draft })}
        disabled={props.disabled}
        testID="trip-draft"
      />
    </Stack>
  );
}

/**
 * "Reise eintragen" (spec 0010, REQ-010; spec 0022, REQ-003): who, from, to, a note and the
 * Reisetaschen; "Speichern · 18 Packstücke" creates the trip, its people and its packing list in
 * one call and closes. A trip changes nothing about planned dishes (spec 0030, REQ-008).
 * `initialRange` fills "Von" and "Bis", e.g. the day of the day window (spec 0016, AC-032) or the
 * days drawn over the grid (AC-028).
 */
export function TripSheet(props: {
  initialRange?: { from: ISODate; to: ISODate };
  /** The cursor starts in "Notiz", after a trip was drawn over the days (spec 0016, REQ-007). */
  focusNote?: boolean;
  /** Spec 0127, REQ-005: an agent's draft, "Vorschlag prüfen", with what is still to fix. */
  seed?: { fields: TripFieldValues; problems: readonly string[] };
  /** After "Speichern" created the trip. */
  onSaved?: () => void;
  onClose: () => void;
}) {
  const me = useCurrentMember();
  const today = useToday();
  const online = useOnlineOnly();
  const bags = usePackingBags();
  const bagItems = usePackingBagItems();
  const [fields, setFields] = useState<TripFieldValues>(
    () =>
      props.seed?.fields ?? {
        who: [me.id],
        range: {
          from: props.initialRange?.from ?? today,
          to: props.initialRange?.to ?? today,
          editing: null,
        },
        note: '',
        draft: false,
        kind: 'trip',
      },
  );
  const [bagIds, setBagIds] = useState<Id[]>([]);
  // Spec 0174, REQ-001: a note, people, dates or bags chosen ask before they go; an agent's draft
  // stays on its card (spec 0127).
  const [opened] = useState(() => JSON.stringify(fields));
  const dirty = !props.seed && (JSON.stringify(fields) !== opened || bagIds.length > 0);
  // On phones the window is as high as its content: "Urlaub" without the Reisetaschen keeps the
  // height, so the choice does not jump away under the finger.
  const [tripHeight, setTripHeight] = useState<number>();
  const { who, range, kind } = fields;
  const movedText = useMovedChoresText();
  // Spec 0080, REQ-004: only a Reise has a packing list.
  const packs = kind === 'trip';
  const problems = validateTripDraft({ memberIds: who, from: range.from, to: range.to });

  // The Packstücke of the new packing list, for the button.
  const newItemCount =
    !packs || bagIds.length === 0
      ? 0
      : planPackingList({
          trip: { id: 'draft', from: range.from, to: range.to },
          bagIds,
          bags,
          bagItems,
          newId: () => 'draft',
        }).items.length;

  const save = () => {
    if (online.disabled || problems.noOne || problems.toBeforeFrom) return;
    try {
      createTrip({
        memberIds: who,
        from: range.from,
        to: range.to,
        note: fields.note.trim(),
        bagIds: packs ? bagIds : [],
        draft: fields.draft,
        kind,
      });
    } catch (failure) {
      toast.show({ message: messageOf(failure) });
      return;
    }
    const moved = movedText(undefined, {
      id: 'new',
      from: range.from,
      to: range.to,
      members: who.map((memberId) => ({ id: memberId, memberId })),
      draft: fields.draft,
      kind,
    });
    // Spec 0172, REQ-001: only what moves elsewhere is said, not the saving itself.
    if (moved) toast.show({ message: moved });
    props.onSaved?.();
    props.onClose();
  };

  return (
    <Sheet
      visible
      onClose={() => discardFirst(dirty, props.onClose)}
      title={props.seed ? 'Vorschlag prüfen' : `${tripKindLabel(kind)} eintragen`}
      testID="trip-sheet"
      size="m"
      actions={{
        primary: {
          label: saveLabel(newItemCount),
          icon: 'check',
          onPress: save,
          disabled: online.disabled || problems.noOne,
          hint: online.hint ?? (problems.noOne ? tripNoOneHint(kind) : undefined),
          testID: 'trip-save',
        },
      }}
    >
      <View
        onLayout={(event) => {
          if (packs && range.editing === null) setTripHeight(event.nativeEvent.layout.height);
        }}
        style={{ minHeight: packs ? undefined : tripHeight, gap: 18 }}
      >
        {props.seed ? (
          <DraftProblems lines={props.seed.problems} testID="trip-draft-problems" />
        ) : null}
        <TripFields value={fields} onChange={setFields} focusNote={props.focusNote} effectNote />
        {packs ? (
          <TripBagChips selected={bagIds} onChange={setBagIds} disabled={online.disabled} />
        ) : null}
      </View>
    </Sheet>
  );
}

/** "Von  Fr 1.1.2027": opens the month calendar for this field. */
function DateField(props: {
  label: string;
  value: ISODate;
  open: boolean;
  onPress: () => void;
  disabled?: boolean;
  error?: string;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <Pressable
        testID={props.testID}
        accessibilityRole="button"
        {...expandableA11y(
          `${props.label}: ${formatPickerDate(props.value)}`,
          props.open,
          Platform.OS,
        )}
        onPress={props.onPress}
        disabled={props.disabled}
        accessibilityState={{ disabled: !!props.disabled }}
        style={(state) => {
          const { pressed, focused } = state as { pressed: boolean; focused?: boolean };
          return [
            {
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              minHeight: 46,
              paddingHorizontal: 14,
              borderRadius: theme.shape.radius.input,
              borderWidth: props.open ? 2 : 1,
              borderColor: props.error
                ? theme.colors.warnText
                : props.open
                  ? theme.colors.accent
                  : theme.colors.border,
              backgroundColor: theme.colors.surface,
              opacity: props.disabled ? 0.45 : pressed ? 0.7 : 1,
            },
            focused ? { borderColor: theme.colors.text } : null,
          ];
        }}
      >
        <Text variant="smallStrong" color="muted" style={{ width: 36 }}>
          {props.label}
        </Text>
        <Text testID={`${props.testID}-value`}>{formatPickerDate(props.value)}</Text>
      </Pressable>
      {props.error ? (
        <Text variant="small" color="warn" testID={`${props.testID}-error`}>
          {props.error}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The month calendar in the trip window: starts with the field's month, ‹ › page without a
 * limit, the range from "Von" to "Bis" is marked across months and years (AC-042).
 */
function RangeCalendar(props: {
  month: ISODate;
  range: RangePick;
  today: ISODate;
  onMonth: (month: ISODate) => void;
  onPick: (date: ISODate) => void;
}) {
  const { range } = props;
  return (
    <MonthCalendar
      month={props.month}
      onMonthChange={props.onMonth}
      onSelect={props.onPick}
      title={monthTitle(props.month)}
      weekdayLabels={weekdayHeads(false)}
      previousLabel="Voriger Monat"
      nextLabel="Nächster Monat"
      dayLabel={formatPickerDate}
      marked={{ from: range.from, to: range.to }}
      focusDate={range.editing === 'to' ? range.to : range.from}
      today={props.today}
      hint={range.editing === 'from' ? 'Wähle „Von“' : 'Wähle „Bis“'}
      testID="range"
    />
  );
}
