import {
  CHORE_NOTICE_OPTIONS,
  choreRemindHint,
  draftNextAssignee,
  draftNextDueOn,
  hasNextDueField,
  MAX_TURNS,
  monthName,
  offersChoreNotice,
  rhythmPatch,
  rotationFrom,
  rotationTurns,
  seasonLabel,
  seasonMonths,
  TIME_FIELD_WORDS,
  turnsSummary,
  weekdayShortName,
  type Assignment,
  type ChoreDraft,
  type ChoreDraftErrors,
  type ChoreDraftPart,
  type ChoreEffortChoice,
  type ChoreRhythm,
  type Id,
  type ISODate,
  type Member,
  type TimeOfDay,
} from '@housekeeping/core';
import {
  Chip,
  ChoiceChips,
  revealInScrollParent,
  Row,
  Stack,
  SwitchRow,
  Text,
  TextField,
  TimeField,
} from '@housekeeping/ui';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { View, type HostInstance } from 'react-native';

import { DateChips } from './date-chips';
import { Stepper } from './stepper';

// The chore form (spec 0011, REQ-009): one form for „Neue Aufgabe“ and „Bearbeiten“, its rhythm
// and assignment parts also under „Mehr Angaben“ in „Was hast du erledigt?“. The form's state and
// its mapping to a chore live in core (chore-form.ts).

const RHYTHMS: { value: ChoreRhythm; label: string }[] = [
  { value: 'once', label: 'Einmalig' },
  { value: 'weekly', label: 'Wöchentlich' },
  { value: 'monthly', label: 'Monatlich' },
  { value: 'months', label: 'Alle n Monate' },
  { value: 'flexible', label: 'Flexibel' },
  { value: 'asNeeded', label: 'Bei Bedarf' },
];

const ASSIGNMENTS: { value: Assignment['type']; label: string }[] = [
  { value: 'fixed', label: 'Fest' },
  { value: 'rotating', label: 'Abwechselnd' },
  { value: 'anyone', label: 'Egal' },
  { value: 'together', label: 'Zu zweit' },
];

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];

export type DraftUpdate = (patch: Partial<ChoreDraft>, part?: ChoreDraftPart) => void;

/** The form's state; `update` marks the part it changes as touched. */
export function useChoreDraft(initial: () => ChoreDraft): [ChoreDraft, DraftUpdate, () => void] {
  const [draft, setDraft] = useState(initial);
  const update: DraftUpdate = (patch, part) =>
    setDraft((current) => ({
      ...current,
      ...patch,
      touched: part ? { ...current.touched, [part]: true } : current.touched,
    }));
  return [draft, update, () => setDraft(initial())];
}

function Field(props: { label: string; children: ReactNode }) {
  return (
    <Stack gap={8}>
      <Text variant="smallStrong">{props.label}</Text>
      {props.children}
    </Stack>
  );
}

/**
 * „Wähle mindestens einen Tag.“: read out as it appears and moved into the window's view, since
 * „Anlegen“ may stand far below it (spec 0213, REQ-010, A14-04); like a field's own error.
 */
function WeekdayError(props: {
  text: string;
  days: RefObject<HostInstance | null>;
  testID: string;
}) {
  const { days } = props;
  useEffect(() => {
    // The days with it, so the chips to tap stand in view too.
    requestAnimationFrame(() => revealInScrollParent(days.current, { align: 'nearest' }));
  }, [days]);
  return (
    <View accessibilityRole="alert">
      <Text variant="small" color="warn" testID={props.testID}>
        {props.text}
      </Text>
    </View>
  );
}

/**
 * Rhythm chips and the details of the chosen rhythm. `prefix` keeps test ids apart. With `dates`
 * (the chore form) also „Nächstes Mal“ and, creating, „Zuletzt erledigt (optional)“ (spec 0026,
 * REQ-002); `isNew`: „Bei Bedarf“ makes the assignment „Egal“ (REQ-004).
 */
export function RhythmField(props: {
  draft: ChoreDraft;
  update: DraftUpdate;
  today: ISODate;
  weekdayError?: string;
  prefix?: string;
  isNew?: boolean;
  dates?: boolean;
}) {
  const { draft, update } = props;
  const id = (name: string) => `${props.prefix ?? ''}${name}`;
  const set = (patch: Partial<ChoreDraft>) => update(patch, 'rhythm');
  const weekdayRow = useRef<HostInstance>(null);
  const toggleWeekday = (day: number) =>
    set({
      weekdays: draft.weekdays.includes(day)
        ? draft.weekdays.filter((entry) => entry !== day)
        : [...draft.weekdays, day],
    });
  return (
    <Field label="Rhythmus">
      <Row wrap gap={8}>
        {RHYTHMS.map((option) => (
          <Chip
            key={option.value}
            label={option.label}
            selected={draft.rhythm === option.value}
            onPress={() => set(rhythmPatch(draft, option.value, props.isNew ?? false))}
            testID={id(`rec-${option.value}`)}
          />
        ))}
      </Row>
      {draft.rhythm === 'once' ? (
        <DateChips
          today={props.today}
          value={draft.onceDate}
          onChange={(onceDate) => set({ onceDate })}
          noneLabel="Ohne Datum"
          min={props.today}
          testIDPrefix={id('once-date')}
        />
      ) : null}
      {draft.rhythm === 'weekly' ? (
        <Stack gap={10}>
          <View ref={weekdayRow}>
            <Row wrap gap={6}>
              {WEEKDAYS.map((day) => (
                <Chip
                  key={day}
                  label={weekdayShortName(day)}
                  selected={draft.weekdays.includes(day)}
                  onPress={() => toggleWeekday(day)}
                  testID={id(`wd-${day}`)}
                />
              ))}
            </Row>
          </View>
          {props.weekdayError ? (
            <WeekdayError text={props.weekdayError} days={weekdayRow} testID={id('wd-error')} />
          ) : null}
          <Stepper
            label="Wochen"
            value={draft.everyWeeks}
            min={1}
            max={8}
            onChange={(everyWeeks) => set({ everyWeeks })}
            format={(value) => (value === 1 ? 'jede Woche' : `alle ${value} Wochen`)}
            testID={id('weeks')}
          />
        </Stack>
      ) : null}
      {draft.rhythm === 'monthly' ? (
        <Stepper
          label="Tag im Monat"
          value={draft.monthDay}
          min={1}
          max={31}
          onChange={(monthDay) => set({ monthDay })}
          format={(value) => `am ${value}.`}
          testID={id('month-day')}
        />
      ) : null}
      {draft.rhythm === 'months' ? (
        <Stepper
          label="Monate"
          value={draft.everyMonths}
          min={2}
          max={12}
          onChange={(everyMonths) => set({ everyMonths })}
          format={(value) => (value === 12 ? 'jährlich' : `alle ${value} Monate`)}
          testID={id('months')}
        />
      ) : null}
      {draft.rhythm === 'flexible' ? (
        <Stack gap={6}>
          <Stepper
            label="Tage"
            value={draft.everyDays}
            min={1}
            max={90}
            onChange={(everyDays) => set({ everyDays })}
            format={(value) => `etwa alle ${value} Tage`}
            testID={id('days')}
          />
          <Text variant="small" color="muted">
            Die Uhr startet nach jeder Erledigung neu.
          </Text>
        </Stack>
      ) : null}
      {draft.rhythm === 'asNeeded' ? (
        <Text variant="small" color="muted">
          Wird nie fällig. Du findest sie unter „Alle“ und bei „Was anderes erledigt?“.
        </Text>
      ) : null}
      {props.dates && hasNextDueField(draft.rhythm) ? (
        <Stack gap={12}>
          {props.isNew ? (
            <Field label="Zuletzt erledigt (optional)">
              <DateChips
                today={props.today}
                past
                value={draft.lastDoneOn}
                onChange={(lastDoneOn) => update({ lastDoneOn })}
                noneLabel="Ohne Datum"
                max={props.today}
                testIDPrefix={id('last-done')}
              />
            </Field>
          ) : null}
          <Field label={draft.rhythm === 'flexible' ? 'Nächstes Mal etwa' : 'Nächstes Mal'}>
            <DateChips
              today={props.today}
              value={draftNextDueOn(draft)}
              onChange={(nextDueOn) => {
                if (nextDueOn) update({ nextDueOn }, 'nextDue');
              }}
              min={props.today}
              testIDPrefix={id('next-due')}
            />
          </Field>
        </Stack>
      ) : null}
    </Field>
  );
}

/** Who does it: fixed (with the person), alternating, anyone, both. */
export function AssignmentField(props: {
  draft: ChoreDraft;
  update: DraftUpdate;
  members: Member[];
  prefix?: string;
}) {
  const { draft } = props;
  const id = (name: string) => `${props.prefix ?? ''}${name}`;
  const set = (patch: Partial<ChoreDraft>) => props.update(patch, 'assignment');
  const nextId = draftNextAssignee(
    draft,
    props.members.map((entry) => entry.id),
  );
  return (
    <Field label="Zuständigkeit">
      <Row wrap gap={8}>
        {ASSIGNMENTS.map((option) => (
          <Chip
            key={option.value}
            label={option.label}
            selected={draft.assignment === option.value}
            onPress={() => set({ assignment: option.value })}
            testID={id(`as-${option.value}`)}
          />
        ))}
      </Row>
      {draft.assignment === 'rotating' ? (
        <Field label="Als Nächstes dran">
          <Row wrap gap={8}>
            {props.members.map((member) => (
              <Chip
                key={member.id}
                label={member.name}
                icon="user"
                selected={nextId === member.id}
                onPress={() => props.update({ nextAssigneeId: member.id })}
                testID={id(`next-${member.id}`)}
              />
            ))}
          </Row>
        </Field>
      ) : null}
      {draft.assignment === 'rotating' ? (
        <TurnsField
          draft={draft}
          members={props.members}
          nextId={nextId}
          set={set}
          prefix={props.prefix}
        />
      ) : null}
      {draft.assignment === 'fixed' ? (
        <Row wrap gap={8}>
          {props.members.map((member) => (
            <Chip
              key={member.id}
              label={member.name}
              icon="user"
              selected={draft.fixedMemberId === member.id}
              onPress={() => set({ fixedMemberId: member.id })}
              testID={id(`as-member-${member.id}`)}
            />
          ))}
        </Row>
      ) : (
        <Text variant="small" color="muted">
          {draft.assignment === 'rotating'
            ? `${turnsSummary(rotationFrom(props.members, nextId), draft.turns)}, dann wieder von vorn.`
            : draft.assignment === 'anyone'
              ? 'Wer es zuerst macht.'
              : 'Braucht euch beide und zählt für beide.'}
        </Text>
      )}
    </Field>
  );
}

/**
 * „Wie oft hintereinander“ (spec 0206, REQ-001): per person of the rotation how often she is up
 * in a row before the next one, 1–9.
 */
function TurnsField(props: {
  draft: ChoreDraft;
  members: Member[];
  /** „Als Nächstes dran“: the steppers start with her (spec 0213, REQ-004, Z14-03). */
  nextId: Id | undefined;
  set: (patch: Partial<ChoreDraft>) => void;
  prefix?: string;
}) {
  const { draft } = props;
  const rotation: Assignment = {
    type: 'rotating',
    memberIds: props.members.map((member) => member.id),
    turns: draft.turns,
  };
  return (
    <Field label="Wie oft hintereinander">
      <Stack gap={8}>
        {rotationFrom(props.members, props.nextId).map((member) => (
          <Stepper
            key={member.id}
            // Spec 0213, REQ-007 (Y14-03): named like the line it changes, „Enrico 2×“.
            label={member.name}
            value={rotationTurns(rotation, member.id)}
            min={1}
            max={MAX_TURNS}
            onChange={(count) => props.set({ turns: { ...draft.turns, [member.id]: count } })}
            format={(value) => `${member.name} ${value}×`}
            testID={`${props.prefix ?? ''}turns-${member.id}`}
          />
        ))}
      </Stack>
    </Field>
  );
}

const monthLabel = (month: number) => monthName(month - 1);

/** „Saison“: all year, or only from one month to another (AC-050). */
function SeasonField(props: { draft: ChoreDraft; update: DraftUpdate }) {
  const { draft, update } = props;
  const label = draft.seasonOn ? seasonLabel(seasonMonths(draft.seasonFrom, draft.seasonTo)) : '';
  return (
    <Stack gap={4}>
      <SwitchRow
        label="Nur in einer Saison"
        description={draft.seasonOn ? label || 'ganzjährig' : 'ganzjährig'}
        value={draft.seasonOn}
        onValueChange={(seasonOn) => update({ seasonOn }, 'season')}
        testID="season"
      />
      {draft.seasonOn ? (
        <Stack gap={8}>
          <Stepper
            label="Von"
            value={draft.seasonFrom}
            min={1}
            max={12}
            onChange={(seasonFrom) => update({ seasonFrom }, 'season')}
            format={(value) => `ab ${monthLabel(value)}`}
            testID="season-from"
          />
          <Stepper
            label="Bis"
            value={draft.seasonTo}
            min={1}
            max={12}
            onChange={(seasonTo) => update({ seasonTo }, 'season')}
            format={(value) => `bis ${monthLabel(value)}`}
            testID="season-to"
          />
        </Stack>
      ) : null}
    </Stack>
  );
}

/**
 * „Uhrzeit“ of a chore (spec 0013, REQ-007; chosen from hour and minute, spec 0027 REQ-007) with
 * its switch „Erinnern“ (spec 0027, REQ-009). It is not part of the core draft; the sheets add it
 * to the chore's fields.
 */
export interface ChoreTime {
  value: TimeOfDay | undefined;
  set: (time: TimeOfDay | undefined) => void;
  remind: boolean;
  setRemind: (remind: boolean) => void;
  /** „Vorwarnung“ in days, 0 = none (spec 0059, REQ-004). */
  notice: number;
  setNotice: (days: number) => void;
  reset: () => void;
}

export function useChoreTime(
  initial: TimeOfDay | undefined,
  initialRemind = true,
  initialNotice = 0,
): ChoreTime {
  const [value, setValue] = useState(initial);
  const [remind, setRemind] = useState(initialRemind);
  const [notice, setNotice] = useState(initialNotice);
  return {
    value,
    // Without a time „Erinnern“ is on, so a time chosen again reminds (AC-038).
    set: (time) => {
      setValue(time);
      if (time === undefined) setRemind(true);
    },
    remind,
    setRemind,
    notice,
    setNotice,
    reset: () => {
      setValue(initial);
      setRemind(initialRemind);
      setNotice(initialNotice);
    },
  };
}

/**
 * „Vorwarnung“ (spec 0059, REQ-004): from so many days before the Termin the chore stands in the
 * bell. Only for a rhythm with a fixed Termin (AC-023); offline greyed out with the hint.
 */
function ChoreNoticeField(props: { time: ChoreTime; offlineHint?: string }) {
  const { time } = props;
  // A stored Vorwarnung outside the chips (written elsewhere) stays selectable as it is.
  const options = CHORE_NOTICE_OPTIONS.some((option) => option.value === time.notice)
    ? CHORE_NOTICE_OPTIONS
    : [...CHORE_NOTICE_OPTIONS, { value: time.notice, label: `${time.notice} Tage` }];
  return (
    <Field label="Vorwarnung">
      <ChoiceChips
        label="Vorwarnung"
        value={String(time.notice)}
        onChange={(days) => time.setNotice(Number(days))}
        options={options.map((option) => ({ value: String(option.value), label: option.label }))}
        disabled={props.offlineHint !== undefined}
        hint={props.offlineHint ?? 'Steht so lange vor dem Termin in der Glocke.'}
        testID="chore-notice"
      />
    </Field>
  );
}

/**
 * The field „Uhrzeit (optional)“ with ✕ and, with a time, the switch „Erinnern“ for the whole
 * household; its hint says whether whoever is up gets a notice in the app (AC-035; spec 0051).
 * Offline both are greyed out with the hint.
 */
function ChoreTimeField(props: { time: ChoreTime; offlineHint?: string }) {
  const { time } = props;
  const offline = props.offlineHint !== undefined;
  return (
    <Stack gap={4}>
      <TimeField
        label="Uhrzeit (optional)"
        accessibilityName="Uhrzeit"
        {...TIME_FIELD_WORDS}
        value={time.value}
        onChange={time.set}
        optional
        clearLabel="Uhrzeit entfernen"
        hint={props.offlineHint}
        disabled={offline}
        testID="chore-due-time"
      />
      {time.value ? (
        <SwitchRow
          label="Erinnern"
          description={choreRemindHint(time.remind)}
          value={time.remind}
          onValueChange={time.setRemind}
          disabled={offline}
          testID="chore-remind"
        />
      ) : null}
    </Stack>
  );
}

/** The whole form: title, room, rhythm, assignment, time, effort, season. */
export function ChoreFormFields(props: {
  draft: ChoreDraft;
  update: DraftUpdate;
  errors: ChoreDraftErrors;
  onClearError: (field: keyof ChoreDraftErrors) => void;
  onSubmit: () => void;
  today: ISODate;
  members: Member[];
  time: ChoreTime;
  /** Offline: the time is greyed out with this hint (the other fields stay as they were). */
  offlineHint?: string;
  autoFocus?: boolean;
  /** „Neue Aufgabe“: „Zuletzt erledigt“ and „Bei Bedarf“ → „Egal“ (spec 0026). */
  isNew?: boolean;
}) {
  const { draft, update } = props;
  return (
    <Stack gap={20}>
      <TextField
        label="Titel"
        placeholder="z. B. Bad putzen"
        value={draft.title}
        onChangeText={(title) => {
          update({ title });
          props.onClearError('title');
        }}
        error={props.errors.title}
        autoFocus={props.autoFocus}
        returnKeyType="done"
        onSubmitEditing={props.onSubmit}
        testID="chore-title"
      />
      <TextField
        label="Raum (optional)"
        placeholder="z. B. Bad"
        value={draft.room}
        onChangeText={(room) => update({ room })}
        testID="chore-room"
      />
      <RhythmField
        draft={draft}
        update={(patch, part) => {
          update(patch, part);
          props.onClearError('weekdays');
        }}
        today={props.today}
        weekdayError={props.errors.weekdays}
        isNew={props.isNew}
        dates
      />
      <AssignmentField draft={draft} update={update} members={props.members} />
      <ChoreTimeField time={props.time} offlineHint={props.offlineHint} />
      {offersChoreNotice(draft.rhythm) ? (
        <ChoreNoticeField time={props.time} offlineHint={props.offlineHint} />
      ) : null}
      <Field label="Aufwand">
        <ChoiceChips<ChoreEffortChoice>
          label="Aufwand"
          value={draft.effort}
          onChange={(effort) => update({ effort })}
          options={[
            { value: '1', label: '1 · leicht' },
            { value: '2', label: '2 · mittel' },
            { value: '3', label: '3 · groß' },
          ]}
          testID="effort"
        />
      </Field>
      <SeasonField draft={draft} update={update} />
    </Stack>
  );
}
