import {
  deleteWorkout,
  discardWorkout,
  restoreWorkout,
  saveWorkoutAsTemplate,
  useCurrentMemberId,
  useMembers,
  useSportTypes,
  useToday,
  useWorkout,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  canSaveAsTemplate,
  FORMER_MEMBER,
  setDuration,
  setWorkoutNote,
  sportTypeOf,
  ticksOnEntry,
  usesExercises,
  usesRoutes,
  usesTrack,
  workoutDayLabel,
  workoutPerson,
  workoutPhase,
  workoutTitle,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  ChoiceChips,
  ComposerBar,
  EmptyState,
  IconButton,
  Menu,
  Notice,
  openKeyboardNow,
  Row,
  Screen,
  ScreenHeader,
  Section,
  SPORT_THEME_ID,
  Stack,
  Text,
  ThemeProvider,
  toast,
  useBreakpoint,
  useKeyboardGlide,
  useTheme,
  useWakeLock,
  type MenuOption,
} from '@housekeeping/ui';
import { useIsFocused, useRouter, type Href } from 'expo-router';
import { Fragment, useEffect, useRef, useState } from 'react';
import { ScrollView, View, type HostInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { confirmFirst } from '@/features/shell/confirm-dialog';
import { useOnlineOnly } from '@/features/shell/offline';
import { forgetCurrentPlace, useOpenerBack, usePageParams } from '@/lib/url-state';

import { CaptureBar, CapturePhotos, useCaptureDock } from './capture-bar';
import { CaptureGlowProvider } from './capture-glow';
import { CircuitSheet } from './circuit-sheet';
import { GroupExercises } from './group-training';
import { NextTimeButton, nextTimeAtEnd, useNextTime } from './next-time';
import { DurationSheet, useNoteSheet } from './note-sheet';
import { firstName, sportIcon, useMemberNames } from './sport-labels';
import { TemplateNameSheet } from './template-name-sheet';
import { templateHref } from './template-screen';
import { HostedTimerBar } from './timer-bar';
import { TIMER_PATH, useSportTimer } from './timer-context';
import { useDarkBrowserChrome } from './timer-screen';
import { useTogether } from './together';
import { TrackView } from './track-view';
import { useTrainingChange } from './training-change';
import { useTrainingGroup, type TrainingGroup } from './training-group';
import { studioHref, workoutHref } from './training-start';
import { TerminSheet, WorkoutCalendar } from './workout-calendar';
import { BOOK_PAGE_MAX_WIDTH, BOOK_WIDTH, NoteLine, WorkoutExercises } from './workout-exercises';
import { WorkoutRoutes } from './workout-routes';
import { useWorkoutSheet } from './workout-sheet';

/** The width of „Im Studio“ on tablets and desktops. */
const STUDIO_MAX_WIDTH = 760;

/**
 * The page of one training (spec 0148, REQ-004): today's, planned and past ones alike, in the
 * normal app. Head: name, day, Sportart, Dauer and Notiz (each a tap away), ⛶ „Im Studio“ and ⋯.
 * Below the Mitschrift and the exercises as set tables, the Routen or the Strecke. Nothing runs.
 * A former member's training stays read-only (spec 0132, AC-047).
 */
export function WorkoutScreen() {
  const { params } = usePageParams('trainingseinheit');
  const workout = useWorkout(params.id);
  const group = useTrainingGroup(workout);
  const origin = useOpenerBack('trainings');
  const router = useRouter();
  const sportTypes = useSportTypes();
  const names = useMemberNames();
  const today = useToday();
  const { isPhone } = useBreakpoint();
  // Deleted elsewhere (the menu, another device): back to where the page was opened from.
  const shown = useRef(false);
  const leave = origin.leave;
  useEffect(() => {
    if (workout) shown.current = true;
    else if (shown.current) {
      shown.current = false;
      leave();
    }
  }, [workout, leave]);

  if (!workout || !group) {
    return (
      <Screen
        testID="workout-page"
        maxWidth={BOOK_PAGE_MAX_WIDTH}
        header={<ScreenHeader title="Training" backLabel={origin.label} onBack={origin.back} />}
      >
        <NotFound onBack={() => router.replace('/sport/trainings')} />
      </Screen>
    );
  }

  // Spec 0155, REQ-001: „geplant“ only ahead, „nicht gemacht“ only for a missed plan.
  const phase = workoutPhase(workout, today);
  const state = phase === 'planned' ? ' · geplant' : phase === 'missed' ? ' · nicht gemacht' : '';
  // Spec 0151, Entscheidung 10: „Enrico · mit Nadja“.
  const along = group.people
    .filter((person) => person.workout.id !== workout.id)
    .map((person) => person.name);
  const withOthers = along.length > 0 ? ` · mit ${joinNames(along)}` : '';
  return (
    <CaptureGlowProvider>
      <Screen
        testID="workout-page"
        // Spec 0154, AC-012: on wide screens head, content and Mitschrift in one centred column.
        maxWidth={BOOK_PAGE_MAX_WIDTH}
        // Spec 0149, REQ-001: the Mitschrift at the bottom like a chat line, riding with the keyboard.
        footerFloats
        footer={
          workout.memberId === null ? undefined : <CaptureFooter workout={workout} group={group} />
        }
        header={
          <ScreenHeader
            title={workoutTitle(workout, sportTypes)}
            subtitle={`${workoutPerson(workout, names)}${withOthers}${state}`}
            subtitleStays
            backLabel={origin.label}
            onBack={origin.back}
            right={
              <TrainingActions
                workout={workout}
                group={group}
                iconSize={isPhone ? 44 : 40}
                onDeleted={() => {
                  shown.current = false;
                  origin.leave();
                }}
              />
            }
            testID="workout-page-header"
          />
        }
      >
        <TrainingBook workout={workout} group={group} studio={false} />
      </Screen>
    </CaptureGlowProvider>
  );
}

/**
 * „Im Studio“ (REQ-008, AC-023): the same page dark on the whole screen without navigation, bigger
 * rows, the screen stays on; „Schließen“ goes back to the page. No clock runs.
 */
export function StudioScreen() {
  return (
    <ThemeProvider themeId={SPORT_THEME_ID} mode="dark">
      <StudioView />
    </ThemeProvider>
  );
}

function StudioView() {
  const { params } = usePageParams('studio');
  const workout = useWorkout(params.id);
  const group = useTrainingGroup(workout);
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const sportTypes = useSportTypes();
  const { isPhone } = useBreakpoint();
  const glide = useKeyboardGlide();
  const bar = useRef<HostInstance>(null);
  const dock = useCaptureDock(bar);
  useDarkBrowserChrome(theme.colors.bg);
  // The Sport tabs keep the Studio mounted after „Schließen“; keep the screen on only while it is in front.
  useWakeLock(useIsFocused());
  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace(params.id ? workoutHref(params.id) : ('/sport/trainings' as Href));
  };
  const gutter = isPhone ? theme.shape.gutter : 36;
  const column = {
    paddingHorizontal: gutter,
    width: '100%',
    maxWidth: STUDIO_MAX_WIDTH + 2 * gutter,
    alignSelf: 'center',
  } as const;
  return (
    <CaptureGlowProvider>
      <View testID="studio" style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        <View
          style={{
            paddingTop: insets.top + 8,
            paddingHorizontal: gutter,
            paddingBottom: 8,
            width: '100%',
            maxWidth: STUDIO_MAX_WIDTH + 2 * gutter,
            alignSelf: 'center',
          }}
        >
          <Row gap={12} style={{ minHeight: 48 }}>
            <Text variant="heading" style={{ flex: 1 }} numberOfLines={1} testID="studio-title">
              {workout ? workoutTitle(workout, sportTypes) : 'Training'}
            </Text>
            <Button
              label="Schließen"
              icon="x"
              variant="secondary"
              onPress={close}
              testID="studio-close"
            />
          </Row>
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: gutter,
            paddingBottom: workout && workout.memberId !== null ? 32 : insets.bottom + 32,
            width: '100%',
            maxWidth: STUDIO_MAX_WIDTH + 2 * gutter,
            alignSelf: 'center',
          }}
        >
          {workout && group ? (
            <TrainingBook workout={workout} group={group} studio />
          ) : (
            <NotFound onBack={() => router.replace('/sport/trainings')} />
          )}
        </ScrollView>
        {/* Spec 0149, REQ-001: the Mitschrift stays at the bottom „Im Studio“ too. */}
        {workout && group && workout.memberId !== null ? (
          <View ref={bar} {...dock}>
            <View
              ref={glide}
              style={{
                borderTopWidth: 1,
                borderTopColor: theme.colors.border,
                backgroundColor: theme.colors.bg,
                paddingTop: 10,
                paddingBottom: insets.bottom + 10,
              }}
            >
              <View style={column}>
                <GroupCaptureBar group={group} testID="studio-capture" />
              </View>
            </View>
          </View>
        ) : null}
      </View>
    </CaptureGlowProvider>
  );
}

/** Spec 0149, REQ-001: the Mitschrift at the bottom of the page, the timer bar above it. */
function CaptureFooter(props: { workout: WorkoutListItem; group: TrainingGroup }) {
  const own = useRef<HostInstance>(null);
  // Spec 0154, REQ-005: the page of a training has no tab bar on the phone.
  const dock = useCaptureDock(own);
  return (
    <View ref={own} {...dock}>
      <ComposerBar testID="workout-page-composer">
        <View style={BOOK_WIDTH}>
          <HostedTimerBar />
          <GroupCaptureBar group={props.group} testID="workout-page-capture" />
        </View>
      </ComposerBar>
    </View>
  );
}

/**
 * Spec 0151, REQ-005: the Mitschrift writes into the training of the person in the filter, else
 * mine; „Nadja: …“ goes to Nadja. A bar per training: its draft and pictures stay with it.
 */
function GroupCaptureBar(props: { group: TrainingGroup; testID: string }) {
  const { group } = props;
  const me = useCurrentMemberId();
  const target = group.target;
  const forOther =
    target.memberId !== me ? group.people.find((p) => p.workout.id === target.id) : undefined;
  return (
    <CaptureBar key={target.id} workout={target} forPerson={forOther?.name} testID={props.testID} />
  );
}

/** „Nadja“, „Nadja und Klaus“. */
function joinNames(names: readonly string[]): string {
  return names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}`;
}

/**
 * AC-009: `/sport/training?id=<id>`, the former Trainingsmodus, leads to the training's page. Spec
 * 0154, AC-014 (R-38): it is forgotten as a place first, so the page never leads back to it (after
 * deleting, back to the address that opened the deleted training again, and the toast was lost).
 */
export function TrainingRedirect() {
  const { params } = usePageParams('training');
  const router = useRouter();
  const href = params.id ? workoutHref(params.id) : ('/sport/trainings' as Href);
  useEffect(() => {
    // After the place tracker took this address in (it runs after its children's effects).
    const frame = requestAnimationFrame(() => {
      forgetCurrentPlace();
      router.replace(href);
    });
    return () => cancelAnimationFrame(frame);
  }, [href, router]);
  return null;
}

function NotFound(props: { onBack: () => void }) {
  return (
    <EmptyState
      icon="dumbbell"
      title="Training nicht gefunden"
      text="Vielleicht wurde es gelöscht."
      testID="workout-not-found"
    >
      <Button
        label="Zu den Trainings"
        variant="secondary"
        onPress={props.onBack}
        testID="workout-not-found-back"
      />
    </EmptyState>
  );
}

type TrainingAction =
  'next' | 'template' | 'timer' | 'delete' | `copy:${string}` | `join:${string}`;

/**
 * ⛶ and ⋯ of the page (REQ-004): „Im Studio“; „Als Vorlage speichern“ (online, spec 0142),
 * „Für Nadja kopieren“ at mine or „Für mich kopieren“ at hers, „Zirkel-Timer“, „Training löschen“
 * after the dialog with „Rückgängig“ (AC-010; the one place to delete it, review S-13).
 */
function TrainingActions(props: {
  workout: WorkoutListItem;
  group: TrainingGroup;
  iconSize: number;
  onDeleted: () => void;
}) {
  const { workout } = props;
  const router = useRouter();
  const me = useCurrentMemberId();
  const members = useMembers();
  const sportTypes = useSportTypes();
  const online = useOnlineOnly();
  const together = useTogether();
  const timer = useSportTimer();
  const readOnly = workout.memberId === null;
  // Spec 0142, REQ-001: „Als Vorlage speichern“ asks for the name in a sheet.
  const [naming, setNaming] = useState<{ visible: boolean; opening: number }>();
  const [circuit, setCircuit] = useState<{ visible: boolean; opening: number }>();
  const nextTime = useNextTime(workout);
  const title = workoutTitle(workout, sportTypes);
  // Spec 0151, REQ-001: „Nadja dazunehmen“ at mine, „Mitmachen“ at hers.
  const joins: MenuOption<TrainingAction>[] = readOnly
    ? []
    : together.candidates(workout).map((id) => ({
        value: `join:${id}` as const,
        label:
          id === me
            ? 'Mitmachen'
            : `${firstName(members.find((member) => member.id === id)?.name ?? '')} dazunehmen`,
      }));
  const others = props.group.people.filter((person) => person.workout.id !== workout.id);

  const copies: MenuOption<TrainingAction>[] = readOnly
    ? []
    : workout.memberId === me
      ? members
          .filter((member) => member.id !== me)
          .map((member) => ({
            value: `copy:${member.id}` as const,
            label: `Für ${firstName(member.name)} kopieren`,
          }))
      : [{ value: `copy:${me}`, label: 'Für mich kopieren' }];
  const options: MenuOption<TrainingAction>[] = [
    // Spec 0150, REQ-008; spec 0155, AC-022: here only while the page has no button for it.
    ...(readOnly || nextTimeAtEnd(workout)
      ? []
      : [{ value: 'next' as const, label: 'Nächstes Mal planen' }]),
    ...(canSaveAsTemplate(workout) && !readOnly
      ? [
          {
            value: 'template' as const,
            label: 'Als Vorlage speichern',
            disabled: online.disabled,
            hint: online.hint,
          },
        ]
      : []),
    ...joins,
    ...copies,
    ...(readOnly ? [] : [{ value: 'timer' as const, label: 'Zirkel-Timer' }]),
    { value: 'delete', label: 'Training löschen' },
  ];

  const remove = () =>
    confirmFirst({
      title: `„${title}“ löschen?`,
      message:
        others.length > 0
          ? `Mit allen Übungen, Sätzen und Notizen. ${others.length === 1 ? `Das Training von ${others[0]?.name} bleibt.` : 'Die Trainings der anderen bleiben.'}`
          : 'Mit allen Übungen, Sätzen und Notizen.',
      confirmLabel: 'Löschen',
      needsNetwork: false,
      onConfirm: () => {
        const removed = deleteWorkout(workout.id);
        props.onDeleted();
        if (!removed) return;
        toast.show({
          message: `„${workoutTitle(removed, sportTypes)}“ gelöscht`,
          actionLabel: 'Rückgängig',
          onAction: () => restoreWorkout(removed),
        });
      },
      testID: 'workout-delete',
    });

  const act = (action: TrainingAction) => {
    if (action === 'delete') remove();
    else if (action === 'next') nextTime.open();
    else if (action === 'template') {
      setNaming((before) => ({ visible: true, opening: (before?.opening ?? 0) + 1 }));
    } else if (action === 'timer') {
      if (timer.run) router.push(TIMER_PATH);
      else setCircuit((before) => ({ visible: true, opening: (before?.opening ?? 0) + 1 }));
    } else if (action.startsWith('join:')) {
      together.join(workout, action.slice('join:'.length));
    } else {
      const memberId = action.slice('copy:'.length);
      together.copy(workout, memberId === me ? undefined : { memberId });
    }
  };

  return (
    <Row gap={4}>
      {readOnly ? null : (
        <IconButton
          icon="maximize"
          label="Im Studio"
          hint="Dunkel, groß, der Bildschirm bleibt an"
          variant="soft"
          size={props.iconSize}
          onPress={() => router.push(studioHref(workout.id))}
          testID="workout-page-studio"
        />
      )}
      <Menu<TrainingAction>
        trigger="icon"
        icon="ellipsis"
        iconSize={props.iconSize}
        label="Mehr"
        accessibilityLabel={`Mehr zu ${title}`}
        options={options}
        onChange={act}
        testID="workout-page-more"
      />
      {/* Spec 0154, AC-002: each sheet its own key; two with the same one kept one of them open. */}
      {naming ? (
        <TemplateNameSheet
          key={`name-${naming.opening}`}
          visible={naming.visible}
          title="Als Vorlage speichern"
          initialName={workout.name ?? sportTypeOf(workout.sportKey, sportTypes).name}
          onSave={(name) => {
            const id = saveWorkoutAsTemplate(workout.id, name);
            setNaming((before) => before && { ...before, visible: false });
            toast.show({
              message: `Vorlage „${name}“ gespeichert`,
              actionLabel: 'Öffnen',
              onAction: () => router.push(templateHref(id)),
            });
          }}
          onClose={() => setNaming((before) => before && { ...before, visible: false })}
          testID="workout-template-name"
        />
      ) : null}
      {circuit ? (
        <CircuitSheet
          key={`circuit-${circuit.opening}`}
          visible={circuit.visible}
          onClose={() => setCircuit((before) => before && { ...before, visible: false })}
        />
      ) : null}
      <Fragment key="next">{nextTime.sheet}</Fragment>
    </Row>
  );
}

/**
 * What the page and „Im Studio“ share: the head's fields, the Notiz, the Mitschrift and the
 * exercises, Routen or Strecke. `studio`: bigger rows, without the Termin and the group's links.
 */
function TrainingBook(props: { workout: WorkoutListItem; group: TrainingGroup; studio: boolean }) {
  const { workout, group, studio } = props;
  const sportTypes = useSportTypes();
  const names = useMemberNames();
  const today = useToday();
  const sheet = useWorkoutSheet();
  const change = useTrainingChange(workout.id);
  const notes = useNoteSheet('workout-note-sheet');
  const nextTime = useNextTime(workout);
  const [duration, setDurationShown] = useState<{ visible: boolean; opening: number }>();
  const readOnly = workout.memberId === null;
  const sport = sportTypeOf(workout.sportKey, sportTypes);
  const editor =
    workout.updatedBy && workout.updatedBy !== workout.memberId
      ? names[workout.updatedBy]
      : undefined;

  const openSheet = () => sheet.open({ workoutId: workout.id });
  // Spec 0158, REQ-009: the day changes with its Termin.
  const [movingDay, setMovingDay] = useState(false);
  const editNote = () =>
    notes.open({
      title: 'Notiz zum Training',
      initial: workout.note ?? '',
      save: (text) => change((current) => setWorkoutNote(current, text)),
    });
  const minutes = workout.durationS === null ? undefined : Math.round(workout.durationS / 60);

  return (
    <Stack gap={20} style={studio ? undefined : BOOK_WIDTH}>
      {workout.sync === 'rejected' ? (
        <Notice
          icon="circle-alert"
          text="Nicht gespeichert: Der Server hat diese Änderung abgelehnt."
          action={
            <Button
              label="Verwerfen"
              variant="secondary"
              size="sm"
              onPress={() => discardWorkout(workout.id)}
              testID="workout-page-discard"
            />
          }
          testID="workout-page-rejected"
        />
      ) : workout.sync === 'pending' ? (
        <Text variant="small" color="muted" testID="workout-page-sync">
          Wird gesendet
        </Text>
      ) : null}
      {readOnly ? (
        <Text color="muted" testID="workout-page-read-only">
          {FORMER_MEMBER} – das Training lässt sich nur noch löschen.
        </Text>
      ) : (
        // REQ-004: name, day and Sportart open „Training bearbeiten“; Dauer and Notiz their sheet.
        <Row wrap gap={8}>
          <Chip
            label={workout.name ?? 'Name'}
            icon="pencil"
            accessibilityLabel={workout.name ? `Name: ${workout.name}, ändern` : 'Name geben'}
            onPress={openSheet}
            testID="workout-page-name"
          />
          <Chip
            label={workoutDayLabel(workout, today)}
            icon="calendar-days"
            accessibilityLabel={`Tag: ${workoutDayLabel(workout, today)}, ändern`}
            onPress={() => setMovingDay(true)}
            testID="workout-page-day"
          />
          <Chip
            label={sport.name}
            icon={sportIcon(sport.icon)}
            accessibilityLabel={`Sportart: ${sport.name}, ändern`}
            onPress={openSheet}
            testID="workout-page-sport"
          />
          <Chip
            label={minutes === undefined ? 'Dauer –' : `Dauer ${minutes} min`}
            icon="clock"
            onPress={() => {
              // Spec 0154, AC-001: on the iPhone the keyboard comes with the tap.
              openKeyboardNow();
              setDurationShown((before) => ({
                visible: true,
                opening: (before?.opening ?? 0) + 1,
              }));
            }}
            testID="workout-page-duration"
          />
          {workout.note ? null : (
            <Chip
              label="Notiz"
              icon="sticky-note"
              accessibilityLabel="Notiz zum Training schreiben"
              onPress={editNote}
              testID="workout-page-add-note"
            />
          )}
        </Row>
      )}
      {workout.note ? (
        <NoteLine
          text={workout.note}
          label="Notiz zum Training"
          disabled={readOnly}
          onPress={editNote}
          testID="workout-page-note"
        />
      ) : null}
      {studio ? null : (
        <>
          {/* Spec 0136, REQ-008: the Termin it hangs at, or „Im Kalender eintragen“. */}
          <WorkoutCalendar workout={workout} readOnly={readOnly} />
          {movingDay ? (
            <TerminSheet
              workout={workout}
              date={workout.date}
              onClose={() => setMovingDay(false)}
            />
          ) : null}
          {editor ? (
            <Text variant="small" color="muted" testID="workout-page-editor">
              {`Zuletzt geändert von ${editor}`}
            </Text>
          ) : null}
        </>
      )}
      {/* REQ-007, AC-022: a Strecken-Sportart shows its Strecke; a tap changes it. */}
      {usesTrack(workout, sportTypes) ? (
        <Section title="Strecke">
          <TrackView workout={workout} onEdit={readOnly ? undefined : openSheet} />
        </Section>
      ) : null}
      {usesExercises(workout, sportTypes) ? (
        <Section title="Übungen">
          {group.workouts && !readOnly ? (
            <Stack gap={12}>
              {/* Spec 0151, REQ-002: „Alle · Enrico · Nadja“. */}
              <ChoiceChips
                options={[
                  { value: 'all', label: 'Alle' },
                  ...group.people.map((person) => ({
                    value: person.memberId,
                    label: person.name,
                    dot: person.color,
                  })),
                ]}
                value={group.filter}
                onChange={group.setFilter}
                label="Personen"
                testID="workout-page-people"
              />
              <GroupExercises group={group} large={studio} />
            </Stack>
          ) : (
            <WorkoutExercises
              workout={workout}
              ticks={ticksOnEntry(workout, today)}
              readOnly={readOnly}
              large={studio}
              onChange={change}
            />
          )}
        </Section>
      ) : null}
      {usesRoutes(workout, sportTypes) ? (
        <Section title="Routen">
          <WorkoutRoutes workout={workout} mode="live" readOnly={readOnly} onChange={change} />
        </Section>
      ) : null}
      {/* Spec 0149, REQ-008: the pictures the Mitschrift read. */}
      <CapturePhotos workout={workout} testID="workout-page-capture" />
      {/* Spec 0150, REQ-008: at the end of the page as well as in ⋯. */}
      {studio || readOnly ? null : <NextTimeButton workout={workout} onPress={nextTime.open} />}
      {/* Spec 0154, AC-002: each sheet its own key („1“ twice kept the Notiz open, R-04). */}
      <Fragment key="next">{nextTime.sheet}</Fragment>
      <Fragment key="note">{notes.sheet}</Fragment>
      {duration ? (
        <DurationSheet
          key={`duration-${duration.opening}`}
          visible={duration.visible}
          initial={minutes === undefined ? '' : String(minutes)}
          onSave={(value) => {
            setDurationShown((before) => before && { ...before, visible: false });
            change((current) => setDuration(current, value));
          }}
          onClose={() => setDurationShown((before) => before && { ...before, visible: false })}
        />
      ) : null}
    </Stack>
  );
}
