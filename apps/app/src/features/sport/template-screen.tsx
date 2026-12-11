import {
  changeWorkoutTemplate,
  deleteWorkoutTemplate,
  OfflineError,
  renameWorkoutTemplate,
  startTraining,
  useActivitySeries,
  useActivitySeriesExceptions,
  useCurrentMemberId,
  useHousehold,
  useSportTypes,
  useToday,
  useWorkouts,
  useWorkoutTemplates,
} from '@housekeeping/api';
import {
  sportTypeOf,
  templatePlanDay,
  templateSubtitle,
  templateWorkout,
  type WorkoutTemplate,
} from '@housekeeping/core';
import {
  Button,
  EmptyState,
  IconButton,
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
import { useCallback, useEffect, useRef, useState } from 'react';

import { confirmFirst } from '@/features/shell/confirm-dialog';
import { errorMessage } from '@/features/shell/error-message';
import { OFFLINE_EDIT_HINT, undoAction, useOnlineOnly } from '@/features/shell/offline';
import { useOpenerBack, usePageParams } from '@/lib/url-state';

import { useMemberNames } from './sport-labels';
import { TemplateNameSheet } from './template-name-sheet';
import { useTrainingStart, workoutHref } from './training-start';
import { BOOK_PAGE_MAX_WIDTH, WorkoutExercises, type TrainingChange } from './workout-exercises';

/** The page of a Vorlage, `/sport/trainings/vorlagen/<id>` (spec 0142, Entscheidung 15). */
export function templateHref(id: string) {
  return `/sport/trainings/vorlagen/${id}` as const;
}

/**
 * „Jetzt starten“ (REQ-005; spec 0148, REQ-011): a training of mine today with the Vorlage's name
 * and its sets open, through the offline queue; its page opens.
 */
export function useStartTemplate(): (template: WorkoutTemplate) => void {
  const router = useRouter();
  return useCallback(
    (template: WorkoutTemplate) => {
      try {
        const started = startTraining({
          sportKey: template.sportKey,
          name: template.name,
          exercises: template.exercises,
        });
        router.push(workoutHref(started.id));
      } catch (caught) {
        toast.show({ message: errorMessage(caught, 'Das Training ließ sich nicht starten.') });
      }
    },
    [router],
  );
}

/**
 * The page of a Vorlage (REQ-003): name, Sportart and who saved it, „Einplanen“ and „Jetzt
 * starten“, the exercises with their sets in the table of spec 0148, „Umbenennen“ and
 * „Vorlage löschen“. Every member may change it; offline it only reads (AC-012).
 */
export function TemplateScreen() {
  const { params } = usePageParams('trainingsvorlage');
  const template = useWorkoutTemplates().find((candidate) => candidate.id === params.id);
  const origin = useOpenerBack('trainings');
  const router = useRouter();
  const sportTypes = useSportTypes();
  const names = useMemberNames();
  const workouts = useWorkouts();
  const series = useActivitySeries();
  const exceptions = useActivitySeriesExceptions();
  const today = useToday();
  const household = useHousehold();
  const me = useCurrentMemberId();
  const online = useOnlineOnly();
  const trainingStart = useTrainingStart();
  const start = useStartTemplate();
  const { isPhone } = useBreakpoint();
  const [renaming, setRenaming] = useState<number>();
  const [renameVisible, setRenameVisible] = useState(false);
  const templateId = template?.id;

  const change: TrainingChange = useCallback(
    (update) => {
      if (!templateId || !me) return;
      try {
        changeWorkoutTemplate(templateId, (exercises) => {
          const before = templateWorkout(
            { id: templateId, name: '', sportKey: '', exercises, createdBy: null },
            { householdId: household.id, memberId: me, today },
          );
          const after = update(before);
          return after === before ? exercises : after.exercises;
        });
      } catch (caught) {
        toast.show({
          message:
            caught instanceof OfflineError
              ? OFFLINE_EDIT_HINT
              : errorMessage(caught, 'Die Änderung ließ sich nicht speichern.'),
        });
      }
    },
    [templateId, me, household.id, today],
  );

  // Deleted elsewhere (another device): back to where the page was opened from.
  const shown = useRef(false);
  const leave = origin.leave;
  useEffect(() => {
    if (template) shown.current = true;
    else if (shown.current) {
      shown.current = false;
      leave();
    }
  }, [template, leave]);

  if (!template || !me) {
    return (
      <Screen
        testID="template-page"
        maxWidth={BOOK_PAGE_MAX_WIDTH}
        header={<ScreenHeader title="Vorlage" backLabel={origin.label} onBack={origin.back} />}
      >
        <EmptyState
          icon="dumbbell"
          title="Vorlage nicht gefunden"
          text="Vielleicht wurde sie gelöscht."
          testID="template-not-found"
        >
          <Button
            label="Zu den Trainings"
            variant="secondary"
            onPress={() => router.replace('/sport/trainings')}
            testID="template-not-found-back"
          />
        </EmptyState>
      </Screen>
    );
  }

  const sport = sportTypeOf(template.sportKey, sportTypes);
  // REQ-008: once the creator left the household, the Vorlage stays without „von …“.
  const creator = template.createdBy === null ? undefined : names[template.createdBy];

  // Spec 0152, REQ-009 (AC-025): asks first; only „Löschen“ deletes (then „Rückgängig“ as before).
  const remove = () =>
    confirmFirst({
      title: `„${template.name}“ löschen?`,
      // Spec 0156, REQ-001 (R-16): what stays.
      message: 'Trainings aus dieser Vorlage bleiben erhalten.',
      confirmLabel: 'Löschen',
      onConfirm: () => {
        try {
          shown.current = false;
          const undo = deleteWorkoutTemplate(template.id);
          origin.leave();
          toast.show({
            message: `Vorlage „${template.name}“ gelöscht`,
            actionLabel: 'Rückgängig',
            onAction: undoAction(undo),
          });
        } catch (caught) {
          shown.current = true;
          toast.show({ message: errorMessage(caught) });
        }
      },
      testID: 'template-delete',
    });

  const plan = () => {
    const day = templatePlanDay(template, workouts, series, exceptions, today);
    // Spec 0150, REQ-001: „Training starten“ with the Vorlage chosen and the day of its next Termin.
    trainingStart.open(template.sportKey, undefined, { date: day.date, template: template.id });
  };

  const openRename = () => {
    setRenaming((before) => (before ?? 0) + 1);
    setRenameVisible(true);
  };

  const rename = isPhone ? (
    <IconButton
      icon="pencil"
      size={44}
      label="Umbenennen"
      disabled={online.disabled}
      onPress={openRename}
      testID="template-page-rename"
    />
  ) : (
    <Button
      label="Umbenennen"
      icon="pencil"
      variant="secondary"
      size="sm"
      disabled={online.disabled}
      hint={online.hint}
      onPress={openRename}
      testID="template-page-rename"
    />
  );

  return (
    <Screen
      testID="template-page"
      // Spec 0154, AC-012: as wide and centred as the page of a training.
      maxWidth={BOOK_PAGE_MAX_WIDTH}
      header={
        <ScreenHeader
          title={template.name}
          subtitle={['Vorlage', sport.name, creator ? `von ${creator}` : undefined]
            .filter(Boolean)
            .join(' · ')}
          subtitleStays
          backLabel={origin.label}
          onBack={origin.back}
          right={
            <>
              {rename}
              <Button
                label="Jetzt starten"
                icon="play"
                size="sm"
                onPress={() => start(template)}
                testID="template-page-start"
              />
            </>
          }
          testID="template-page-header"
        />
      }
    >
      <Stack gap={20}>
        {online.hint ? (
          <Text variant="small" color="muted" testID="template-page-offline">
            {online.hint}
          </Text>
        ) : null}
        <Row wrap gap={12} style={{ alignItems: 'center' }}>
          <Text color="muted" testID="template-page-summary">
            {templateSubtitle(template, workouts, today)}
          </Text>
          <Button
            label="Einplanen"
            icon="calendar-plus"
            variant="secondary"
            size="sm"
            onPress={plan}
            testID="template-page-plan"
          />
        </Row>
        <Section title="Übungen">
          <WorkoutExercises
            workout={templateWorkout(template, {
              householdId: household.id,
              memberId: me,
              today,
            })}
            ticks={false}
            readOnly={online.disabled}
            onChange={change}
          />
        </Section>
        <Row>
          <Button
            label="Vorlage löschen"
            icon="trash"
            variant="ghost"
            disabled={online.disabled}
            hint={online.hint}
            onPress={remove}
            testID="template-page-delete"
          />
        </Row>
      </Stack>
      {renaming !== undefined ? (
        <TemplateNameSheet
          key={renaming}
          visible={renameVisible}
          title="Vorlage umbenennen"
          initialName={template.name}
          onSave={(name) => {
            renameWorkoutTemplate(template.id, name);
            setRenameVisible(false);
          }}
          onClose={() => setRenameVisible(false)}
          testID="template-rename"
        />
      ) : null}
    </Screen>
  );
}
