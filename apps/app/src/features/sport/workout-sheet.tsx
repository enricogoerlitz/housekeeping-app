import {
  discardWorkout,
  saveWorkout,
  useMembers,
  useSportColors,
  useSportTypes,
  useToday,
  useWorkouts,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  addDays,
  durationMinutesError,
  FORMER_MEMBER,
  isSportKey,
  isTrackSport,
  trackFormErrors,
  trackFormOf,
  trackFromForm,
  recentSportKeys,
  SPORT_TYPES,
  sportTypeOf,
  WORKOUT_NAME_MAX,
  WORKOUT_NOTE_MAX,
  workoutTitle,
  type ISODate,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  GroupLabel,
  Notice,
  Row,
  Sheet,
  Stack,
  Text,
  TextField,
} from '@housekeeping/ui';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

import { DayChoice } from './day-choice';
import { sportIcon } from './sport-labels';
import { TrackFields } from './track-fields';

/**
 * What opens the sheet: a training to change. Spec 0150: every new training comes from „Training
 * starten“ (REQ-001), so this sheet only changes one that is there.
 */
export interface WorkoutSheetRequest {
  workoutId: string;
}

const WorkoutSheetContext = createContext<{ open: (request: WorkoutSheetRequest) => void }>({
  open: () => undefined,
});

/** Opens „Training bearbeiten“ from the page of a training (its name, day and Sportart). */
export function useWorkoutSheet(): { open: (request: WorkoutSheetRequest) => void } {
  return useContext(WorkoutSheetContext);
}

/** Holds the one training sheet of Sport; the pages open it. */
export function WorkoutSheetProvider(props: { children: ReactNode }) {
  // The last request stays while the sheet slides out; each opening starts with fresh fields.
  const [shown, setShown] = useState<{ request: WorkoutSheetRequest; opening: number }>();
  const [visible, setVisible] = useState(false);
  const value = useMemo(
    () => ({
      open: (request: WorkoutSheetRequest) => {
        setShown((current) => ({ request, opening: (current?.opening ?? 0) + 1 }));
        setVisible(true);
      },
    }),
    [],
  );
  return (
    <WorkoutSheetContext.Provider value={value}>
      {props.children}
      {shown ? (
        <WorkoutSheet
          key={shown.opening}
          visible={visible}
          request={shown.request}
          onClose={() => setVisible(false)}
        />
      ) : null}
    </WorkoutSheetContext.Provider>
  );
}

/** Quick choices of „Dauer“ in minutes (REQ-001). */
const QUICK_MINUTES = [30, 45, 60, 90] as const;

/**
 * „Training bearbeiten“ (spec 0111, REQ-001, REQ-005, REQ-006): Sportart, Name, Tag, Dauer or
 * Strecke, Person, Notiz of a training that is there. Saving goes through the offline queue, so the
 * sheet works without network. A former member's training opens read-only (REQ-009).
 */
function WorkoutSheet(props: {
  visible: boolean;
  request: WorkoutSheetRequest;
  onClose: () => void;
}) {
  const workouts = useWorkouts();
  const existing: WorkoutListItem | undefined = workouts.find(
    (workout) => workout.id === props.request.workoutId,
  );
  if (!existing) return null;
  return (
    <EditSheet
      visible={props.visible}
      existing={existing}
      workouts={workouts}
      onClose={props.onClose}
    />
  );
}

function EditSheet(props: {
  visible: boolean;
  existing: WorkoutListItem;
  workouts: readonly WorkoutListItem[];
  onClose: () => void;
}) {
  const { existing, workouts } = props;
  const members = useMembers();
  const today = useToday();
  const sportTypes = useSportTypes();
  const colors = useSportColors();
  const readOnly = existing.memberId === null;
  const [sportKey, setSportKey] = useState(existing.sportKey);
  const [name, setName] = useState(existing.name ?? '');
  const [date, setDate] = useState<ISODate>(existing.date);
  const [minutes, setMinutes] = useState(
    existing.durationS ? String(Math.round(existing.durationS / 60)) : '',
  );
  const [memberId, setMemberId] = useState(existing.memberId);
  const [note, setNote] = useState(existing.note ?? '');
  const [error, setError] = useState<string | undefined>();
  // Spec 0139, REQ-004: a Strecken-Sportart takes distance and time instead of minutes.
  const [form, setForm] = useState(() => trackFormOf(existing));
  const track = isTrackSport(sportKey, sportTypes);
  // Spec 0148, Entscheidung 3: the Dauer is optional.
  const trackErrors = trackFormErrors(form, false);
  // Recently used first, then the rest of the list (REQ-001, AC-007); a key of a newer app
  // version stays choosable on its own training (AC-011).
  const sportKeys = useMemo(() => {
    const keys: string[] = recentSportKeys(workouts, SPORT_TYPES.length);
    if (!isSportKey(existing.sportKey)) keys.unshift(existing.sportKey);
    return keys;
  }, [workouts, existing]);
  const durationError = track
    ? Object.values(trackErrors).find(Boolean)
    : minutes.trim() === ''
      ? undefined
      : durationMinutesError(minutes);
  const canSave = !readOnly && durationError === undefined;

  const save = () => {
    if (!canSave || memberId === null) return;
    const values = track ? trackFromForm(form, existing.track) : undefined;
    try {
      saveWorkout({
        id: existing.id,
        memberId,
        sportKey,
        name: name.trim() === '' ? null : name.trim(),
        date,
        durationS: values
          ? (values.durationS ?? null)
          : minutes.trim() === ''
            ? null
            : Number(minutes.trim()) * 60,
        note: note.trim() === '' ? null : note.trim(),
        // AC-019: another Sportart without Strecke drops it.
        ...(values ? { track: values.track } : existing.track ? { track: null } : {}),
      });
      props.onClose();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Das Training ließ sich nicht speichern.',
      );
    }
  };

  return (
    <Sheet
      visible={props.visible}
      onClose={props.onClose}
      title={readOnly ? workoutTitle(existing, sportTypes) : 'Training bearbeiten'}
      size="l"
      testID="workout-sheet"
      actions={
        readOnly
          ? undefined
          : {
              primary: {
                label: 'Speichern',
                onPress: save,
                disabled: !canSave,
                hint: durationError ?? undefined,
                testID: 'workout-save',
              },
            }
      }
    >
      <Stack gap={20}>
        {existing.sync === 'rejected' ? (
          <Notice
            icon="circle-alert"
            text="Nicht gespeichert: Der Server hat diese Änderung abgelehnt."
            action={
              <Button
                label="Verwerfen"
                variant="secondary"
                size="sm"
                onPress={() => {
                  discardWorkout(existing.id);
                  props.onClose();
                }}
                testID="workout-discard"
              />
            }
            testID="workout-rejected"
          />
        ) : null}
        {readOnly ? (
          <Text color="muted" testID="workout-read-only">
            {FORMER_MEMBER} – das Training lässt sich nur noch löschen.
          </Text>
        ) : null}

        <Stack gap={8}>
          <GroupLabel>Sportart</GroupLabel>
          <Row wrap gap={8}>
            {sportKeys.map((key) => {
              const sport = sportTypeOf(key, sportTypes);
              return (
                <Chip
                  key={key}
                  label={sport.name}
                  icon={sportIcon(sport.icon)}
                  selected={sportKey === key}
                  disabled={readOnly}
                  onPress={() => setSportKey(key)}
                  testID={`workout-sport-${key}`}
                />
              );
            })}
          </Row>
        </Stack>

        <TextField
          label="Name (optional)"
          placeholder="z. B. Oberkörper"
          value={name}
          onChangeText={setName}
          maxLength={WORKOUT_NAME_MAX}
          editable={!readOnly}
          testID="workout-name"
        />

        {readOnly ? null : (
          <Stack gap={8}>
            <GroupLabel>Tag</GroupLabel>
            {/* Spec 0148, Entscheidung 2: any day up to a year ahead; the status follows the content. */}
            <DayChoice
              today={today}
              value={date}
              onChange={setDate}
              quick={[
                { date: today, label: 'Heute' },
                { date: addDays(today, 1), label: 'Morgen' },
                { date: addDays(today, -1), label: 'Gestern' },
              ]}
              past
              testIDPrefix="workout-date"
            />
          </Stack>
        )}

        {track ? (
          <TrackFields
            form={form}
            errors={trackErrors}
            sportKey={sportKey}
            onChange={setForm}
            editable={!readOnly}
            testID="workout-track"
          />
        ) : (
          <Stack gap={8}>
            <TextField
              label="Dauer in Minuten (optional)"
              placeholder="z. B. 45"
              value={minutes}
              onChangeText={(value) => setMinutes(value.replace(/[^\d]/g, ''))}
              keyboardType="number-pad"
              maxLength={4}
              editable={!readOnly}
              error={minutes !== '' ? durationError : undefined}
              testID="workout-minutes"
            />
            <Row wrap gap={8}>
              {QUICK_MINUTES.map((quick) => (
                <Chip
                  key={quick}
                  label={`${quick} min`}
                  selected={minutes === String(quick)}
                  disabled={readOnly}
                  onPress={() => setMinutes(String(quick))}
                  testID={`workout-minutes-${quick}`}
                />
              ))}
            </Row>
          </Stack>
        )}

        {members.length > 1 && !readOnly ? (
          <Stack gap={8}>
            <GroupLabel>Person</GroupLabel>
            <Row wrap gap={8}>
              {members.map((member) => (
                <Chip
                  key={member.id}
                  label={member.name}
                  dot={colors[member.id]}
                  selected={memberId === member.id}
                  onPress={() => setMemberId(member.id)}
                  testID={`workout-member-${member.id}`}
                />
              ))}
            </Row>
          </Stack>
        ) : null}

        <TextField
          label="Notiz (optional)"
          placeholder="z. B. Schulter ok"
          value={note}
          onChangeText={setNote}
          multiline
          maxLength={WORKOUT_NOTE_MAX}
          editable={!readOnly}
          testID="workout-note"
        />

        {error ? (
          <Text variant="small" color="warn" testID="workout-error">
            {error}
          </Text>
        ) : null}
      </Stack>
    </Sheet>
  );
}
