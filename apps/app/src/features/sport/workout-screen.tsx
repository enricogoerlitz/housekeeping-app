import {
  deleteWorkout,
  discardWorkout,
  restoreWorkout,
  saveWorkoutAsTemplate,
  useCurrentMemberId,
  useSportTypes,
  useToday,
  useWorkout,
} from '@housekeeping/api';
import {
  canSaveAsTemplate,
  FORMER_MEMBER,
  sportTypeOf,
  usesExercises,
  usesRoutes,
  usesTrack,
  workoutPerson,
  workoutSubtitle,
  workoutTitle,
} from '@housekeeping/core';
import {
  Button,
  EmptyState,
  IconButton,
  Notice,
  Row,
  Screen,
  ScreenHeader,
  Section,
  Stack,
  Text,
  toast,
  useBreakpoint,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { useOnlineOnly } from '@/features/shell/offline';
import { useOpenerBack, usePageParams } from '@/lib/url-state';

import { CaptureSection } from './capture-section';
import { useMemberNames } from './sport-labels';
import { WorkoutCalendar } from './workout-calendar';
import { useTrainingChange } from './training-change';
import { TemplateNameSheet } from './template-name-sheet';
import { templateHref } from './template-screen';
import { GroupLinks, TogetherActions } from './together';
import { TrackView } from './track-view';
import { trainingHref, useStartPlanned } from './training-start';
import { WorkoutExercises } from './workout-exercises';
import { WorkoutRoutes } from './workout-routes';
import { useWorkoutSheet } from './workout-sheet';

/**
 * The page of one training (spec 0132, REQ-012): sport, person, day, duration or „läuft“, note,
 * Mitschrift and the exercises with their sets (a tap opens „Satz bearbeiten“); „Zuletzt geändert
 * von Nadja“ when someone else changed it last. „Bearbeiten“ opens the sheet of spec 0111, a running
 * training also has „Weiter trainieren“. A former member's training stays read-only (AC-047).
 */
export function WorkoutScreen() {
  const { params } = usePageParams('trainingseinheit');
  const workout = useWorkout(params.id);
  const origin = useOpenerBack('trainings');
  const router = useRouter();
  const sportTypes = useSportTypes();
  const names = useMemberNames();
  const today = useToday();
  const sheet = useWorkoutSheet();
  const change = useTrainingChange(workout?.id);
  const { isPhone } = useBreakpoint();
  const me = useCurrentMemberId();
  const startPlanned = useStartPlanned();
  const online = useOnlineOnly();
  // Spec 0142, REQ-001: „Als Vorlage speichern“ asks for the name in a sheet.
  const [naming, setNaming] = useState<number>();
  const [namingVisible, setNamingVisible] = useState(false);
  // Deleted elsewhere (the sheet, another device): back to where the page was opened from.
  const shown = useRef(false);
  const leave = origin.leave;
  useEffect(() => {
    if (workout) shown.current = true;
    else if (shown.current) {
      shown.current = false;
      leave();
    }
  }, [workout, leave]);

  if (!workout) {
    return (
      <Screen
        testID="workout-page"
        header={<ScreenHeader title="Training" backLabel={origin.label} onBack={origin.back} />}
      >
        <EmptyState
          icon="dumbbell"
          title="Training nicht gefunden"
          text="Vielleicht wurde es gelöscht."
          testID="workout-not-found"
        >
          <Button
            label="Zu den Trainings"
            variant="secondary"
            onPress={() => router.replace('/sport/trainings')}
            testID="workout-not-found-back"
          />
        </EmptyState>
      </Screen>
    );
  }

  const readOnly = workout.memberId === null;
  const running = workout.status === 'running';
  // Spec 0140, REQ-003: a planned training of mine starts from here (AC-012: only my own).
  const planned = workout.status === 'planned';
  const editor =
    workout.updatedBy && workout.updatedBy !== workout.memberId
      ? names[workout.updatedBy]
      : undefined;

  const remove = () => {
    shown.current = false;
    const removed = deleteWorkout(workout.id);
    origin.leave();
    if (!removed) return;
    toast.show({
      message: `„${workoutTitle(removed, sportTypes)}“ gelöscht`,
      actionLabel: 'Rückgängig',
      onAction: () => restoreWorkout(removed),
    });
  };

  const openSheet = () => sheet.open({ workoutId: workout.id });
  // Spec 0145, REQ-002: on phones the pencil, as on a restaurant's or an activity's page, so
  // „Weiter trainieren“ fits beside it.
  const edit = isPhone ? (
    <IconButton
      icon="pencil"
      size={44}
      label="Bearbeiten"
      onPress={openSheet}
      testID="workout-page-edit"
    />
  ) : (
    <Button
      label="Bearbeiten"
      icon="pencil"
      variant="secondary"
      size="sm"
      onPress={openSheet}
      testID="workout-page-edit"
    />
  );
  // REQ-012: a running training keeps „Bearbeiten“ (the sheet without Dauer) next to
  // „Weiter trainieren“.
  const action = readOnly ? undefined : running ? (
    <>
      {edit}
      <Button
        label="Weiter trainieren"
        icon="play"
        size="sm"
        onPress={() => router.push(trainingHref(workout.id))}
        testID="workout-page-continue"
      />
    </>
  ) : planned && workout.memberId === me ? (
    <>
      {edit}
      <Button
        label="Starten"
        icon="play"
        size="sm"
        onPress={() => startPlanned(workout.id)}
        testID="workout-page-start"
      />
    </>
  ) : (
    edit
  );

  return (
    <Screen
      testID="workout-page"
      header={
        <ScreenHeader
          title={workoutTitle(workout, sportTypes)}
          subtitle={workoutSubtitle(workout, workoutPerson(workout, names), today)}
          subtitleStays
          backLabel={origin.label}
          onBack={origin.back}
          right={action}
          testID="workout-page-header"
        />
      }
    >
      <Stack gap={20}>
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
        ) : null}
        {/* Spec 0136, REQ-008: the Termin it hangs at, or „Im Kalender eintragen“. */}
        <WorkoutCalendar workout={workout} readOnly={readOnly} />
        {editor ? (
          <Text variant="small" color="muted" testID="workout-page-editor">
            {`Zuletzt geändert von ${editor}`}
          </Text>
        ) : null}
        {/* Spec 0143, REQ-010: who trains with it; REQ-003, REQ-006: copy it, train together. */}
        <GroupLinks workout={workout} />
        <TogetherActions workout={workout} testID="workout-page" />
        {/* Spec 0139, REQ-009: distance, time, Pace and Teilstrecken of a Strecken-Sportart. */}
        {/* Spec 0140: a planned run has no Strecke yet; it comes with „Fertig“. */}
        {!planned && usesTrack(workout, sportTypes) ? (
          <Section title="Strecke">
            <TrackView
              workout={workout}
              onEdit={readOnly ? undefined : () => sheet.open({ workoutId: workout.id })}
            />
          </Section>
        ) : null}
        {workout.note ? (
          <Section title="Notiz">
            <Text testID="workout-page-note">{workout.note}</Text>
          </Section>
        ) : null}
        {/* Spec 0135, REQ-009: the Mitschrift with its pictures and „Eintragen“, here too. */}
        {planned || (readOnly && !workout.capture && !workout.capturePhotos?.length) ? null : (
          <CaptureSection workout={workout} readOnly={readOnly} testID="workout-page-capture" />
        )}
        {usesExercises(workout, sportTypes) ? (
          <Section title="Übungen">
            <WorkoutExercises
              workout={workout}
              mode={planned ? 'plan' : 'review'}
              readOnly={readOnly}
              onChange={change}
            />
          </Section>
        ) : null}
        {usesRoutes(workout, sportTypes) ? (
          <Section title="Routen">
            <WorkoutRoutes workout={workout} mode="review" readOnly={readOnly} onChange={change} />
          </Section>
        ) : null}
        {/* Spec 0142, REQ-001: a finished or planned training with exercises becomes a Vorlage. */}
        {canSaveAsTemplate(workout) ? (
          <Row>
            <Button
              label="Als Vorlage speichern"
              icon="bookmark-plus"
              variant="secondary"
              // REQ-001: online only, like every write of a Vorlage.
              disabled={online.disabled}
              hint={online.hint}
              onPress={() => {
                setNaming((before) => (before ?? 0) + 1);
                setNamingVisible(true);
              }}
              testID="workout-page-save-template"
            />
          </Row>
        ) : null}
        <Row>
          <Button
            label="Training löschen"
            icon="trash"
            variant={readOnly ? 'secondary' : 'ghost'}
            onPress={remove}
            testID="workout-page-delete"
          />
        </Row>
      </Stack>
      {naming !== undefined ? (
        <TemplateNameSheet
          key={naming}
          visible={namingVisible}
          title="Als Vorlage speichern"
          initialName={workout.name ?? sportTypeOf(workout.sportKey, sportTypes).name}
          onSave={(name) => {
            const id = saveWorkoutAsTemplate(workout.id, name);
            setNamingVisible(false);
            toast.show({
              message: `Vorlage „${name}“ gespeichert`,
              actionLabel: 'Öffnen',
              onAction: () => router.push(templateHref(id)),
            });
          }}
          onClose={() => setNamingVisible(false)}
          testID="workout-template-name"
        />
      ) : null}
    </Screen>
  );
}
