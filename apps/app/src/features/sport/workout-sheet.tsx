import {
  deleteWorkout,
  discardWorkout,
  planTraining,
  restoreWorkout,
  saveWorkout,
  useCurrentMemberId,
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
  emptyTrackForm,
  PLAN_DAYS_AHEAD,
  FORMER_MEMBER,
  isSportKey,
  isTrackSport,
  otherMembers,
  trackFormErrors,
  trackFormOf,
  trackFromForm,
  recentSportKeys,
  SPORT_TYPES,
  sportTypeOf,
  WORKOUT_NAME_MAX,
  WORKOUT_NOTE_MAX,
  workoutTitle,
  type Id,
  type ISODate,
  type WorkoutLinkFields,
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
  toast,
} from '@housekeeping/ui';
import { useRouter, type Href } from 'expo-router';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

import { DateChips } from '@/features/chores/date-chips';

import { PlanChoice, usePlanChoice } from './plan-choice';
import { sportIcon } from './sport-labels';
import {
  TemplateChips,
  useSourceName,
  useTemplateChoice,
  type PlanSource,
} from './template-choice';
import { TrackFields } from './track-fields';

/** What opens the sheet: a training to change, or a new one with a sport already chosen. */
export interface WorkoutSheetRequest {
  workoutId?: string;
  sportKey?: string;
  /** Spec 0136, AC-023: a new training at a Termin: its day, and its link while that day stays. */
  date?: ISODate;
  link?: WorkoutLinkFields;
  /** Spec 0140, REQ-002: „Training planen“: a new planned training, its page opens after it. */
  plan?: boolean;
  /** Spec 0142, REQ-004, REQ-006: the Vorlage or „Wie letztes Mal“ chosen before, and a name. */
  source?: PlanSource;
  name?: string;
  /** Spec 0142, Entscheidung 10: the series whose Termin the day's Termine offer first. */
  seriesId?: Id | null;
}

const WorkoutSheetContext = createContext<{ open: (request: WorkoutSheetRequest) => void }>({
  open: () => undefined,
});

/** Opens „Training eintragen“ from anywhere in Sport: ⊕, the quick starts, a row (REQ-002). */
export function useWorkoutSheet(): { open: (request: WorkoutSheetRequest) => void } {
  return useContext(WorkoutSheetContext);
}

/** Holds the one training sheet of Sport; the pages and the tab bar open it. */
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
 * „Training eintragen“ (REQ-001, REQ-005, REQ-006): Sportart, Name, Datum, Dauer, Person, Notiz.
 * Saving and deleting go through the offline queue, so the sheet works without network and never
 * shows an offline hint. A former member's training opens read-only with „Löschen“ only (REQ-009).
 */
function WorkoutSheet(props: {
  visible: boolean;
  request: WorkoutSheetRequest;
  onClose: () => void;
}) {
  const workouts = useWorkouts();
  const members = useMembers();
  const me = useCurrentMemberId();
  const today = useToday();
  const sportTypes = useSportTypes();
  const colors = useSportColors();
  const existing: WorkoutListItem | undefined = workouts.find(
    (workout) => workout.id === props.request.workoutId,
  );
  const readOnly = existing !== undefined && existing.memberId === null;
  // Spec 0132, REQ-012: a running training has no duration yet; „Fertig“ gives it one.
  const running = existing?.status === 'running';
  // Spec 0140, REQ-002: a planned training has none either, and its day lies ahead.
  const planned = existing ? existing.status === 'planned' : props.request.plan === true;
  const router = useRouter();

  const [sportKey, setSportKey] = useState<string | undefined>(
    existing?.sportKey ?? props.request.sportKey,
  );
  const [name, setName] = useState(existing?.name ?? props.request.name ?? '');
  const [date, setDate] = useState<ISODate>(existing?.date ?? props.request.date ?? today);
  const [minutes, setMinutes] = useState(
    existing?.durationS ? String(Math.round(existing.durationS / 60)) : '',
  );
  const [memberId, setMemberId] = useState(existing?.memberId ?? me);
  // Spec 0142: a new plan takes over a Vorlage or „Wie letztes Mal“ of the chosen person
  // (REQ-006, AC-027) and offers the Termine of its day (Entscheidung 10).
  const newPlan = planned && !existing;
  const [source, setSource] = useState<PlanSource | undefined>(props.request.source);
  const choice = useTemplateChoice({
    sportKey: newPlan ? sportKey : undefined,
    memberId: memberId ?? undefined,
    link: props.request.link,
  });
  const sourceName = useSourceName(
    name,
    setName,
    props.request.source ? props.request.name : undefined,
  );
  const chooseSource = (next: PlanSource | undefined) => {
    setSource(next);
    sourceName.follow(choice.resolve(next)?.name ?? null);
  };
  const planChoice = usePlanChoice({
    initialDate: props.request.date ?? today,
    seriesId:
      props.request.seriesId ??
      props.request.link?.seriesId ??
      choice.resolve(source)?.seriesId ??
      null,
    preset:
      props.request.date && props.request.link
        ? { date: props.request.date, link: props.request.link }
        : undefined,
  });
  // Spec 0143, REQ-004: „Auch für Nadja“ only when a new training is planned.
  const [alsoFor, setAlsoFor] = useState<readonly string[]>([]);
  const [note, setNote] = useState(existing?.note ?? '');
  const [error, setError] = useState<string | undefined>();
  // Spec 0139, REQ-004: a Strecken-Sportart takes distance and time instead of minutes.
  const [form, setForm] = useState(() => (existing ? trackFormOf(existing) : emptyTrackForm('')));
  const track = sportKey !== undefined && isTrackSport(sportKey, sportTypes);
  const trackErrors = trackFormErrors(form, !running);

  // Recently used first, then the rest of the list (REQ-001, AC-007); a key of a newer app
  // version stays choosable on its own training (AC-011).
  const sportKeys = useMemo(() => {
    const keys: string[] = recentSportKeys(workouts, SPORT_TYPES.length);
    if (existing && !isSportKey(existing.sportKey)) keys.unshift(existing.sportKey);
    return keys;
  }, [workouts, existing]);

  // Spec 0140: a planned training has no Ist yet, neither a duration nor a Strecke.
  const durationError = planned
    ? undefined
    : track
      ? Object.values(trackErrors).find(Boolean)
      : running
        ? undefined
        : durationMinutesError(minutes);
  const canSave = !readOnly && sportKey !== undefined && durationError === undefined;

  const save = () => {
    if (!canSave || sportKey === undefined) return;
    const values = track && !planned ? trackFromForm(form, existing?.track) : undefined;
    try {
      if (newPlan) {
        const plan = planTraining({
          sportKey,
          name: name.trim() === '' ? null : name.trim(),
          date: planChoice.date,
          memberId,
          // Spec 0142, Entscheidung 10: the Termin chosen on that day, or none.
          link: planChoice.link,
          exercises: choice.resolve(source)?.exercises,
          alsoFor: alsoFor.filter((id) => id !== memberId),
        });
        props.onClose();
        router.push(`/sport/trainings/${plan.id}` as Href);
        return;
      }
      saveWorkout({
        id: existing?.id,
        memberId,
        sportKey,
        name: name.trim() === '' ? null : name.trim(),
        date,
        durationS: running || planned ? null : (values?.durationS ?? Number(minutes.trim()) * 60),
        note: note.trim() === '' ? null : note.trim(),
        // Spec 0136: a new training at a Termin hangs there, unless its day was changed away.
        link:
          existing === undefined && date === props.request.date ? props.request.link : undefined,
        // AC-019: another Sportart without Strecke drops it.
        ...(values ? { track: values.track } : existing?.track ? { track: null } : {}),
      });
      props.onClose();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Das Training ließ sich nicht speichern.',
      );
    }
  };

  const remove = () => {
    if (!existing) return;
    const removed = deleteWorkout(existing.id);
    props.onClose();
    if (!removed) return;
    toast.show({
      message: `„${workoutTitle(removed, sportTypes)}“ gelöscht`,
      actionLabel: 'Rückgängig',
      onAction: () => restoreWorkout(removed),
    });
  };

  const title = readOnly
    ? workoutTitle(existing, sportTypes)
    : existing
      ? 'Training bearbeiten'
      : planned
        ? 'Training planen'
        : 'Training eintragen';

  return (
    <Sheet
      visible={props.visible}
      onClose={props.onClose}
      title={title}
      size="l"
      testID="workout-sheet"
      actions={
        readOnly
          ? undefined
          : {
              primary: {
                label: existing ? 'Speichern' : planned ? 'Planen' : 'Eintragen',
                onPress: save,
                disabled: !canSave,
                hint: sportKey === undefined ? 'Wähl eine Sportart' : (durationError ?? undefined),
                testID: 'workout-save',
              },
            }
      }
    >
      <Stack gap={20}>
        {existing?.sync === 'rejected' ? (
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
                  onPress={() => {
                    if (key !== sportKey) chooseSource(undefined);
                    setSportKey(key);
                  }}
                  testID={`workout-sport-${key}`}
                />
              );
            })}
          </Row>
        </Stack>

        {newPlan ? (
          <TemplateChips
            choice={choice}
            value={source}
            onChange={chooseSource}
            testIDPrefix="workout"
          />
        ) : null}

        <TextField
          label="Name (optional)"
          placeholder="z. B. Oberkörper"
          value={name}
          onChangeText={setName}
          maxLength={WORKOUT_NAME_MAX}
          editable={!readOnly}
          testID="workout-name"
        />

        {newPlan ? (
          <Stack gap={8}>
            <GroupLabel>Datum</GroupLabel>
            <PlanChoice plan={planChoice} days={14} testIDPrefix="workout-plan" />
          </Stack>
        ) : (
          <Stack gap={8}>
            <GroupLabel>Datum</GroupLabel>
            <DateChips
              today={today}
              past={!planned}
              days={planned ? 14 : 7}
              // Entscheidung 14: a plan from today on; one already overdue keeps its day.
              min={
                planned ? (existing && existing.date < today ? existing.date : today) : undefined
              }
              max={planned ? addDays(today, PLAN_DAYS_AHEAD) : today}
              value={date}
              onChange={(value) => setDate(value ?? today)}
              disabled={readOnly}
              testIDPrefix="workout-date"
            />
          </Stack>
        )}

        {planned ? null : track && sportKey !== undefined ? (
          <TrackFields
            form={form}
            errors={trackErrors}
            sportKey={sportKey}
            onChange={setForm}
            withoutTime={running}
            editable={!readOnly}
            testID="workout-track"
          />
        ) : running ? null : (
          <Stack gap={8}>
            <TextField
              label="Dauer in Minuten"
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
                  onPress={() => {
                    // AC-027: „Wie letztes Mal“ is the chosen person's last training.
                    if (member.id !== memberId && source?.kind === 'last') chooseSource(undefined);
                    setMemberId(member.id);
                  }}
                  testID={`workout-member-${member.id}`}
                />
              ))}
            </Row>
            {newPlan ? (
              <Row wrap gap={8}>
                {otherMembers(
                  members.map((member) => member.id),
                  memberId,
                ).map((id) => {
                  const member = members.find((candidate) => candidate.id === id);
                  const chosen = alsoFor.includes(id);
                  return (
                    <Chip
                      key={id}
                      label={`Auch für ${member?.name ?? ''}`}
                      icon={chosen ? 'check' : 'plus'}
                      selected={chosen}
                      onPress={() =>
                        setAlsoFor((before) =>
                          chosen ? before.filter((other) => other !== id) : [...before, id],
                        )
                      }
                      testID={`workout-also-for-${id}`}
                    />
                  );
                })}
              </Row>
            ) : null}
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

        {existing ? (
          <Button
            label="Training löschen"
            icon="trash"
            variant={readOnly ? 'secondary' : 'ghost'}
            onPress={remove}
            testID="workout-delete"
          />
        ) : null}
      </Stack>
    </Sheet>
  );
}
