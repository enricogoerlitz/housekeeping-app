import {
  deleteTrainingWithTermin,
  discardWorkout,
  removeTrainingPartner,
  replaceTemplateWithWorkout,
  restoreTrainingPartner,
  restoreTrainingWithTermin,
  saveWorkoutAsTemplate,
  useCurrentMemberId,
  useMembers,
  useSportTypes,
  useToday,
  useWorkout,
  useWorkouts,
  useWorkoutTemplates,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  canSaveAsTemplate,
  FORMER_MEMBER,
  genitive,
  setDuration,
  setWorkoutNote,
  sportTypeOf,
  templateNamed,
  templateSubtitle,
  ticksOnEntry,
  usesExercises,
  usesRoutes,
  usesTrack,
  workoutDeleteMessage,
  workoutDayLabel,
  joinNames,
  workoutPerson,
  workoutPhase,
  workoutTitle,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  ChoiceChips,
  EmptyState,
  IconButton,
  Menu,
  Notice,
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
  useTheme,
  useWakeLock,
  type MenuOption,
} from '@housekeeping/ui';
import { useFocusEffect, useIsFocused, useRouter, type Href } from 'expo-router';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { confirmFirst } from '@/features/shell/confirm-dialog';
import { undoAction, useOnlineOnly } from '@/features/shell/offline';
import { forgetCurrentPlace, useOpenerBack, usePageParams } from '@/lib/url-state';

import { CaptureButton, CapturePhotos } from './capture-sheet';
import { CaptureGlowProvider } from './capture-glow';
import { CircuitSheet } from './circuit-sheet';
import { useGoneTraining } from './gone-training';
import { PartnersElsewhere } from './partner-elsewhere';
import { SharedTwice } from './shared-twice';
import { GroupExercises } from './group-training';
import { NextTimeButton, nextTimeAtEnd, useNextTime } from './next-time';
import { DurationSheet, useNoteSheet } from './note-sheet';
import { firstName, sportIcon, useMemberNames } from './sport-labels';
import { SyncNote } from './sync-note';
import { TemplateNameSheet } from './template-name-sheet';
import { templateHref } from './template-screen';
import { HostedTimerBar } from './timer-bar';
import { TIMER_PATH, useSportTimer } from './timer-context';
import { useDarkBrowserChrome } from './timer-screen';
import { useTogether } from './together';
import { TrackView } from './track-view';
import { changeOrTell, tellRefusal, useTrainingChange } from './training-change';
import { useTrainingGroup, type TrainingGroup } from './training-group';
import { studioHref, workoutHref } from './sport-links';
import { TerminSheet, useTerminLeftAlone, WorkoutCalendar } from './workout-calendar';
import { BOOK_PAGE_MAX_WIDTH, BOOK_WIDTH, NoteLine, WorkoutExercises } from './workout-exercises';
import { WorkoutRoutes } from './workout-routes';
import { useWorkoutSheet } from './workout-sheet';
import { useSheetOpening } from './sheet-opening';

/** The width of „Im Studio“ on tablets and desktops. */
const STUDIO_MAX_WIDTH = 760;

/**
 * The page of one training (spec 0148, REQ-004): today's, planned and past ones alike, in the
 * normal app. Head: name, day, Sportart, Dauer and Notiz (each a tap away), ✨ „Mit KI ausfüllen“
 * (spec 0157), ⛶ „Im Studio“ and ⋯. Below the exercises as set tables, the Routen or the Strecke.
 * A former member's training stays read-only (spec 0132, AC-047).
 */
export function WorkoutScreen() {
  const { params } = usePageParams('trainingseinheit');
  const workout = useWorkout(params.id);
  const group = useTrainingGroup(workout);
  // Spec 0201, REQ-009 (SH11-14): „‹ Trainings“ leads to the list, also from another training.
  const origin = useOpenerBack('trainings', { listOnly: true });
  const router = useRouter();
  const sportTypes = useSportTypes();
  const names = useMemberNames();
  const today = useToday();
  const { isPhone } = useBreakpoint();
  // Deleted elsewhere (the menu, another device): back to where the page was opened from.
  const shown = useRef(false);
  // Spec 0170, AC-023 (SP-10): deleted here or elsewhere, the page leaves without a frame of
  // „Training nicht gefunden“ on the way.
  const [seen, setSeen] = useState(false);
  if (workout && !seen) setSeen(true);
  const leave = origin.leave;
  useEffect(() => {
    if (workout) shown.current = true;
    else if (shown.current) {
      shown.current = false;
      leave();
    }
  }, [workout, leave]);
  useGoneTraining({
    workout,
    group,
    onRestored: useCallback((id: string) => router.push(workoutHref(id)), [router]),
  });

  if (!workout || !group) {
    if (seen) {
      return (
        <Screen
          testID="workout-page-leaving"
          maxWidth={BOOK_PAGE_MAX_WIDTH}
          header={<ScreenHeader title="" backLabel={origin.label} onBack={origin.back} />}
        >
          {null}
        </Screen>
      );
    }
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
        // Spec 0154, AC-012: on wide screens head and content in one centred column.
        maxWidth={BOOK_PAGE_MAX_WIDTH}
        // Spec 0157, REQ-004: no Mitschrift at the bottom any more; only a running timer's bar.
        footer={<TimerFooter />}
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
  useDarkBrowserChrome(theme.colors.bg);
  // The Sport tabs keep the Studio mounted after „Schließen“; keep the screen on only while it is in front.
  useWakeLock(useIsFocused());
  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace(params.id ? workoutHref(params.id) : ('/sport/trainings' as Href));
  };
  useGoneTraining({
    workout,
    group,
    onRestored: useCallback((id: string) => router.push(studioHref(id)), [router]),
  });
  const gutter = isPhone ? theme.shape.gutter : 36;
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
            paddingBottom: insets.bottom + 32,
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
      </View>
    </CaptureGlowProvider>
  );
}

/** Spec 0157, AC-013: a running timer's bar at the bottom; the page has no tab bar on phones. */
function TimerFooter() {
  return (
    <View style={BOOK_WIDTH}>
      <HostedTimerBar />
    </View>
  );
}

/**
 * Spec 0157, REQ-004; spec 0151, REQ-005: „Mit KI ausfüllen“ writes into the training of the person
 * in the filter, else mine; „Nadja: …“ goes to Nadja.
 */
function GroupCaptureButton(props: { group: TrainingGroup; iconSize: number }) {
  const { group } = props;
  const me = useCurrentMemberId();
  const target = group.target;
  const forOther =
    target.memberId !== me ? group.people.find((p) => p.workout.id === target.id) : undefined;
  return <CaptureButton workout={target} forPerson={forOther?.name} iconSize={props.iconSize} />;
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
  'next' | 'template' | 'timer' | 'delete' | `copy:${string}` | `join:${string}` | `out:${string}`;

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
  const naming = useSheetOpening();
  const templates = useWorkoutTemplates();
  const workouts = useWorkouts();
  const today = useToday();
  const circuit = useSheetOpening();
  const termin = useTerminLeftAlone(workout, !online.offline);
  const nextTime = useNextTime(workout);
  const title = workoutTitle(workout, sportTypes);
  // Spec 0200, REQ-009 (SA11-18): „Vorlage … gespeichert · Öffnen“ ends when the page is left; on
  // another page its button leads nowhere new. „Rückgängig“ after a delete survives the change.
  const opensTemplate = useRef(false);
  useFocusEffect(
    useCallback(
      () => () => {
        if (opensTemplate.current) toast.hide();
      },
      [],
    ),
  );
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
  // Spec 0201, REQ-010 (SH11-16): who trains along can be taken out again.
  const outs: MenuOption<TrainingAction>[] = readOnly
    ? []
    : others.map((person) => ({
        value: `out:${person.memberId}` as const,
        label: person.memberId === me ? 'Mich herausnehmen' : `${person.name} herausnehmen`,
      }));
  // Spec 0170, AC-015 (SP-28): who trains along already gets no copy.
  const along = new Set(props.group.people.map((person) => person.memberId));

  const copies: MenuOption<TrainingAction>[] = readOnly
    ? []
    : workout.memberId === me
      ? members
          .filter((member) => member.id !== me && !along.has(member.id))
          .map((member) => ({
            value: `copy:${member.id}` as const,
            label: `Für ${firstName(member.name)} kopieren`,
          }))
      : along.has(me ?? '')
        ? []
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
    ...outs,
    ...copies,
    // Spec 0170, AC-015 (SP-15): the Zirkel-Timer counts sets, so only with exercises.
    ...(readOnly || !usesExercises(workout, sportTypes)
      ? []
      : [{ value: 'timer' as const, label: 'Zirkel-Timer' }]),
    { value: 'delete', label: 'Training löschen' },
  ];

  const owner = props.group.people.find((person) => person.workout.id === workout.id)?.name;
  const remove = () =>
    confirmFirst({
      // Spec 0230, REQ-003: in a training of several it says whose, whatever the filter shows.
      title: `„${title}“${owner ? ` von ${owner}` : ''} löschen?`,
      // Spec 0170, AC-022, AC-024 (SP-15, SP-27).
      message: workoutDeleteMessage({
        content: usesExercises(workout, sportTypes)
          ? 'exercises'
          : usesRoutes(workout, sportTypes)
            ? 'routes'
            : usesTrack(workout, sportTypes)
              ? 'track'
              : 'note',
        others: others.map((person) => person.name),
        termin: termin?.name,
        terminGoes: termin?.goes,
      }),
      confirmLabel: 'Löschen',
      needsNetwork: false,
      onConfirm: () => {
        // Spec 0201, REQ-006: online the Termin made for it goes too; „Rückgängig“ brings both.
        const { workout: removed, termin: gone } = deleteTrainingWithTermin(workout.id);
        props.onDeleted();
        if (!removed) return;
        toast.show({
          message: `„${workoutTitle(removed, sportTypes)}“ gelöscht`,
          actionLabel: 'Rückgängig',
          onAction: () => void restoreTrainingWithTermin(removed, gone),
        });
      },
      testID: 'workout-delete',
    });

  const takeOut = (memberId: string) => {
    const person = others.find((other) => other.memberId === memberId);
    if (!person) return;
    const run = () => {
      try {
        const taken = removeTrainingPartner(workout.id, memberId);
        toast.show({
          message:
            memberId === me
              ? 'Du trainierst nicht mehr mit'
              : `${person.name} trainiert nicht mehr mit`,
          actionLabel: 'Rückgängig',
          onAction: () => restoreTrainingPartner(taken),
        });
      } catch (caught) {
        tellRefusal(caught, 'Das ließ sich nicht herausnehmen.');
      }
    };
    // Her part goes when it joined the group; with sets entered already it asks first.
    const joined = !!person.workout.groupId && person.workout.groupId !== person.workout.id;
    const entered = joined
      ? person.workout.exercises.reduce(
          (sum, exercise) => sum + exercise.sets.filter((set) => set.doneAt !== undefined).length,
          0,
        )
      : 0;
    if (entered === 0) {
      run();
      return;
    }
    const whose = memberId === me ? 'Dein' : `${genitive(person.name)}`;
    confirmFirst({
      title: memberId === me ? 'Mich herausnehmen?' : `${person.name} herausnehmen?`,
      message: `${whose} Teil mit ${entered === 1 ? '1 eingetragenen Satz' : `${entered} eingetragenen Sätzen`} wird gelöscht.`,
      confirmLabel: 'Herausnehmen',
      needsNetwork: false,
      onConfirm: run,
      testID: 'workout-take-out',
    });
  };

  const act = (action: TrainingAction) => {
    if (action === 'delete') remove();
    else if (action.startsWith('out:')) takeOut(action.slice('out:'.length));
    else if (action === 'next') nextTime.open();
    // Spec 0170, AC-002 (SP-02, F-01): the keyboard comes with the tap on the menu option.
    else if (action === 'template') naming.open(undefined, 'text');
    else if (action === 'timer') {
      if (timer.run) router.push(TIMER_PATH);
      else circuit.open(undefined);
    } else if (action.startsWith('join:')) {
      together.join(workout, action.slice('join:'.length));
    } else {
      const memberId = action.slice('copy:'.length);
      together.copy(workout, memberId === me ? undefined : { memberId });
    }
  };

  return (
    <Row gap={4}>
      {readOnly ? null : <GroupCaptureButton group={props.group} iconSize={props.iconSize} />}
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
      {naming.shown ? (
        <TemplateNameSheet
          key={`name-${naming.shown.opening}`}
          visible={naming.shown.visible}
          title="Als Vorlage speichern"
          initialName={workout.name ?? sportTypeOf(workout.sportKey, sportTypes).name}
          existing={(name) => {
            const known = templateNamed(templates, name, workout.sportKey);
            return known && templateSubtitle(known, workouts, today);
          }}
          onSave={(name) => {
            const known = templateNamed(templates, name, workout.sportKey);
            const undo = known && replaceTemplateWithWorkout(known.id, workout.id, name);
            const id = known?.id ?? saveWorkoutAsTemplate(workout.id, name);
            naming.close();
            const open = () => {
              opensTemplate.current = false;
              router.push(templateHref(id));
            };
            toast.show({
              place: 'bottom',
              ...(undo
                ? {
                    message: `Vorlage „${name}“ ersetzt`,
                    actionLabel: 'Rückgängig',
                    onAction: undoAction(undo),
                    secondary: { label: 'Öffnen', onPress: open },
                  }
                : {
                    message: `Vorlage „${name}“ gespeichert`,
                    actionLabel: 'Öffnen',
                    onAction: open,
                  }),
              onExpire: () => {
                opensTemplate.current = false;
              },
            });
            // Spec 0231, AC-011: the „Rückgängig“ of a replaced one survives leaving the page.
            opensTemplate.current = !undo;
          }}
          onClose={naming.close}
          testID="workout-template-name"
        />
      ) : null}
      {circuit.shown ? (
        <CircuitSheet
          key={`circuit-${circuit.shown.opening}`}
          visible={circuit.shown.visible}
          workoutId={workout.id}
          onClose={circuit.close}
        />
      ) : null}
      <Fragment key="next">{nextTime.sheet}</Fragment>
    </Row>
  );
}

/**
 * What the page and „Im Studio“ share: the head's fields, the Notiz and the
 * exercises, Routen or Strecke. `studio`: bigger rows, without the Termin and the group's links.
 */
function TrainingBook(props: { workout: WorkoutListItem; group: TrainingGroup; studio: boolean }) {
  const { group, studio } = props;
  // Spec 0230, REQ-003 (S3Z-04): with a person in the filter every field of the page is hers, not
  // only the exercises; in „Alle“ those above stay the page's training.
  const workout = group.shown?.workout ?? props.workout;
  const sportTypes = useSportTypes();
  const names = useMemberNames();
  const today = useToday();
  const sheet = useWorkoutSheet();
  const change = useTrainingChange(workout.id);
  const notes = useNoteSheet('workout-note-sheet');
  const nextTime = useNextTime(props.workout);
  // The sheets keep the training they were opened for, whatever the filter does meanwhile (AC-014).
  const duration = useSheetOpening<{ workoutId: string; person?: string; minutes: string }>();
  const readOnly = workout.memberId === null;
  const sport = sportTypeOf(workout.sportKey, sportTypes);
  const editor =
    workout.updatedBy && workout.updatedBy !== workout.memberId
      ? names[workout.updatedBy]
      : undefined;
  const person = group.people.find((one) => one.workout.id === workout.id)?.name;
  const of = person ? ` · ${person}` : '';

  const openSheet = () => sheet.open({ workoutId: workout.id });
  // Spec 0158, REQ-009: the day changes with its Termin.
  // Spec 0230, AC-014: for the training it was opened for; gone, the sheet closes and never moves
  // the one the page falls back to.
  const [movingDay, setMovingDay] = useState<string>();
  const all = useWorkouts();
  const moving = all.find((item) => item.id === movingDay);
  if (movingDay !== undefined && !moving) setMovingDay(undefined);
  const editNote = () =>
    notes.open({
      workoutId: workout.id,
      title: `Notiz zum Training${of}`,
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
      ) : null}
      {studio ? null : <SharedTwice workout={props.workout} />}
      <PartnersElsewhere group={group} />
      {readOnly ? (
        <Text color="muted" testID="workout-page-read-only">
          {FORMER_MEMBER} – das Training lässt sich nur noch löschen.
        </Text>
      ) : (
        <Stack gap={8}>
          {/* Spec 0230, REQ-003: whose they are while the filter shows one person. */}
          {group.shown ? (
            <Text variant="small" color="muted" testID="workout-page-fields-of">
              {`Angaben von ${group.shown.name}`}
            </Text>
          ) : null}
          {/* REQ-004: name, day and Sportart open „Training bearbeiten“; Dauer and Notiz their sheet. */}
          <View>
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
                onPress={() => setMovingDay(workout.id)}
                testID="workout-page-day"
              />
              <Chip
                label={sport.name}
                icon={sportIcon(sport.icon)}
                accessibilityLabel={`Sportart: ${sport.name}, ändern`}
                onPress={openSheet}
                testID="workout-page-sport"
              />
              {/* Spec 0161, Entscheidung 5: a Strecke has its Zeit in its cells. */}
              {usesTrack(workout, sportTypes) ? null : (
                <Chip
                  label={minutes === undefined ? 'Dauer –' : `Dauer ${minutes} min`}
                  icon="clock"
                  // Spec 0154, AC-001; spec 0170, AC-001: the number pad comes with the tap.
                  onPress={() =>
                    duration.open(
                      {
                        workoutId: workout.id,
                        person,
                        minutes: minutes === undefined ? '' : String(minutes),
                      },
                      'numeric',
                    )
                  }
                  testID="workout-page-duration"
                />
              )}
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
            {/* Spec 0232, REQ-001: in the gap below the chips, so nothing moves when it comes or goes. */}
            <View pointerEvents="none" style={{ position: 'absolute', top: '100%', right: 0 }}>
              {workout.sync === 'pending' ? (
                // There while it waits, its text once that takes long.
                <View testID="workout-page-sync">
                  <SyncNote sync="pending" />
                </View>
              ) : null}
            </View>
          </View>
        </Stack>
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
      {/* Spec 0161, REQ-005: a Strecken-Sportart shows and changes its values right here. */}
      {usesTrack(workout, sportTypes) ? (
        <Section title="Strecke">
          <TrackView
            // Its cells and sheets belong to one training: another one starts anew.
            key={workout.id}
            workout={workout}
            readOnly={readOnly}
            partners={group.people.filter((person) => person.workout.id !== workout.id)}
            onChange={change}
          />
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
          <WorkoutRoutes
            key={workout.id}
            workout={workout}
            mode="live"
            readOnly={readOnly}
            onChange={change}
          />
        </Section>
      ) : null}
      {studio ? null : (
        <>
          {/* Spec 0136, REQ-008: the Termin it hangs at, or „Im Kalender eintragen“; spec 0200,
              REQ-015 (SA11-13): below the exercises, so the first one stands higher. */}
          <WorkoutCalendar key={workout.id} workout={workout} readOnly={readOnly} />
          {moving ? (
            <TerminSheet
              key={moving.id}
              workout={moving}
              date={moving.date}
              onClose={() => setMovingDay(undefined)}
            />
          ) : null}
        </>
      )}
      {/* Spec 0149, REQ-008: the pictures the Mitschrift read. */}
      <CapturePhotos workout={workout} testID="workout-page-capture" />
      {/* Spec 0150, REQ-008: at the end of the page as well as in ⋯. */}
      {studio || readOnly ? null : (
        <NextTimeButton workout={props.workout} onPress={nextTime.open} />
      )}
      {/* Spec 0170 (SP-13): at the end, so a name that comes later moves nothing below it. */}
      {editor && !studio ? (
        <Text variant="small" color="muted" testID="workout-page-editor">
          {`Zuletzt geändert von ${editor}`}
        </Text>
      ) : null}
      {/* Spec 0154, AC-002: each sheet its own key („1“ twice kept the Notiz open, R-04). */}
      <Fragment key="next">{nextTime.sheet}</Fragment>
      <Fragment key="note">{notes.sheet}</Fragment>
      {duration.shown ? (
        <DurationSheet
          key={`duration-${duration.shown.opening}`}
          visible={duration.shown.visible}
          workoutId={duration.shown.value.workoutId}
          person={duration.shown.value.person}
          initial={duration.shown.value.minutes}
          onSave={(value) => {
            duration.close();
            const target = duration.shown?.value.workoutId;
            if (target) changeOrTell(target, (current) => setDuration(current, value));
          }}
          onClose={duration.close}
        />
      ) : null}
    </Stack>
  );
}
