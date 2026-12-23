import { useCurrentMemberId, useWorkouts } from '@housekeeping/api';
import {
  addRoute,
  gradeChoices,
  isTopped,
  moveRoute,
  newRouteBests,
  nextRouteGrade,
  projectChoices,
  removeRoute,
  restoreRoute,
  ROUTE_ATTEMPTS_MAX,
  ROUTE_COLORS,
  ROUTE_NOTE_MAX,
  routeResultLabel,
  routeTitle,
  ROUTES_MAX,
  routeValuesOf,
  setRouteNote,
  stepRouteAttempts,
  toggleRouteTop,
  updateRoute,
  type OpenProject,
  type RouteValues,
  type Workout,
  type WorkoutRoute,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  HoldDot,
  Icon,
  IconButton,
  keyboardFocusRing,
  Menu,
  Notice,
  Row,
  Stack,
  Surface,
  Text,
  toast,
  useTheme,
  useBreakpoint,
} from '@housekeeping/ui';
import { useMemo, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { useNoteSheet } from './note-sheet';
import { useSheetOpening } from './sheet-opening';
import { RouteEditor, type RouteEditorRequest } from './route-editor';
import type { TrainingChange } from './workout-exercises';

/**
 * The Routen of a training (spec 0144, REQ-003, REQ-005; spec 0161): in the Trainingsmodus (`live`)
 * „Nächste Route“ with grade and colour chips (one tap adds a route); on the page of a training the
 * list with „Route hinzufügen“. The routes stand in the order they were climbed, the first on top
 * (spec 0161, REQ-001), and move by their handle ≡ (REQ-002). Each row: grade and colour (a tap
 * opens „Route bearbeiten“), its Notiz right in the row (REQ-004), the attempts with − / + and „Top“
 * as a switch (REQ-003). `readOnly` for a former member.
 */
export function WorkoutRoutes(props: {
  workout: Workout;
  mode: 'live' | 'review';
  readOnly: boolean;
  onChange: TrainingChange;
}) {
  const { workout } = props;
  const workouts = useWorkouts();
  const { isPhone } = useBreakpoint();
  const notes = useNoteSheet('route-note-sheet');
  const editor = useSheetOpening<RouteEditorRequest>();
  const me = useCurrentMemberId();
  const routes = workout.routes;
  const bests = useMemo(
    () => new Set(newRouteBests(workouts, workout).map((best) => best.routeId)),
    [workouts, workout],
  );

  // Spec 0233, REQ-009: what was left open the last times, one tap to go on with it.
  const projects = useMemo(() => projectChoices(workouts, workout), [workouts, workout]);

  // A list of a newer app version is shown as such and never written over (REQ-008).
  if (!routes) {
    return (
      <Notice
        icon="circle-alert"
        text="Diese Routen kann die App noch nicht anzeigen. Aktualisiere die App."
        testID="routes-unknown"
      />
    );
  }

  const open = (request: RouteEditorRequest) => editor.open(request);
  const editing = editor.shown;
  const full = routes.length >= ROUTES_MAX;
  const add = (values: Partial<RouteValues>) => {
    props.onChange((current) => addRoute(current, values, crypto.randomUUID()));
  };
  const remove = (route: WorkoutRoute, index: number) => {
    const restore = removeRoute(workout, route.id).removed;
    if (!restore) return;
    props.onChange((current) => removeRoute(current, route.id).workout);
    toast.show({
      message: `„${routeTitle(route, index)}“ entfernt`,
      // Spec 0200, REQ-009 (SH11-08): one place on the training page.
      place: 'bottom',
      actionLabel: 'Rückgängig',
      onAction: () => props.onChange((current) => restoreRoute(current, restore)),
    });
  };
  const edit = (route: WorkoutRoute) =>
    open({ sportKey: workout.sportKey, routeId: route.id, values: routeValuesOf(route) });
  const note = (route: WorkoutRoute, text: string) => {
    if (setRouteNote(workout, route.id, text) === undefined) {
      toast.show({ message: `Notiz: höchstens ${ROUTE_NOTE_MAX} Zeichen in einer Zeile` });
      return;
    }
    props.onChange((current) => setRouteNote(current, route.id, text) ?? current);
  };
  const live = props.mode === 'live';

  return (
    <Stack gap={12}>
      {live && !props.readOnly ? (
        <NextRoute
          sportKey={workout.sportKey}
          around={nextRouteGrade(workouts, workout)}
          projects={projects}
          full={full}
          onAdd={add}
          onMore={() => open({ sportKey: workout.sportKey })}
        />
      ) : null}
      {routes.length === 0 ? (
        <Text color="muted" testID="routes-empty">
          {/* Spec 0170, AC-025 (SP-15): the tip only for the one who climbs. */}
          {!live
            ? 'Keine Routen erfasst'
            : workout.memberId === me && !props.readOnly
              ? 'Tipp auf den Grad oder die Farbe deiner ersten Route.'
              : 'Noch keine Route.'}
        </Text>
      ) : (
        <Surface padding={0} testID="routes-list">
          {routes.map((route, index) => (
            <RouteRow
              key={route.id}
              route={route}
              index={index}
              last={index === routes.length - 1}
              best={bests.has(route.id)}
              readOnly={props.readOnly}
              phone={isPhone}
              onEdit={() => edit(route)}
              onNote={() =>
                notes.open({
                  workoutId: workout.id,
                  title: `Notiz zu ${routeTitle(route, index)}`,
                  initial: route.note ?? '',
                  singleLine: { maxLength: ROUTE_NOTE_MAX },
                  save: (text) => note(route, text ?? ''),
                })
              }
              onStep={(delta) =>
                props.onChange((current) => stepRouteAttempts(current, route.id, delta))
              }
              onTop={() => props.onChange((current) => toggleRouteTop(current, route.id))}
              onMove={(to) => props.onChange((current) => moveRoute(current, route.id, to))}
              onRemove={() => remove(route, index)}
            />
          ))}
        </Surface>
      )}
      {!live && !props.readOnly ? (
        <Button
          label="Route hinzufügen"
          icon="plus"
          variant="secondary"
          full
          disabled={full}
          hint={full ? `Höchstens ${ROUTES_MAX} Routen` : undefined}
          onPress={() => open({ sportKey: workout.sportKey })}
          testID="routes-add"
        />
      ) : null}
      {notes.sheet}
      {editing ? (
        <RouteEditor
          key={editing.opening}
          visible={editing.visible}
          request={editing.value}
          workoutId={workout.id}
          onClose={editor.close}
          onSave={(values) => {
            editor.close();
            const { routeId } = editing.value;
            props.onChange((current) =>
              routeId
                ? updateRoute(current, routeId, values)
                : addRoute(current, values, crypto.randomUUID()),
            );
          }}
          onDelete={() => {
            editor.close();
            const index = routes.findIndex((route) => route.id === editing.value.routeId);
            const route = routes[index];
            if (route) remove(route, index);
          }}
        />
      ) : null}
    </Stack>
  );
}

/**
 * „Nächste Route“: one tap on a grade or a colour adds an open route (AC-009, Entscheidung 8); on
 * top the projects still open from the last sessions (spec 0233, REQ-009).
 */
function NextRoute(props: {
  sportKey: string;
  around: string | undefined;
  projects: OpenProject[];
  full: boolean;
  onAdd: (values: Partial<RouteValues>) => void;
  onMore: () => void;
}) {
  const hint = props.full ? `Höchstens ${ROUTES_MAX} Routen` : undefined;
  return (
    <Surface testID="routes-next">
      <Stack gap={10}>
        <Row justify="space-between" gap={8}>
          <Text variant="sectionLabel" color="muted" heading>
            Nächste Route
          </Text>
          {props.full ? (
            <Text variant="small" color="muted" testID="routes-full">
              {hint}
            </Text>
          ) : null}
        </Row>
        {props.projects.length > 0 ? (
          <Stack gap={4}>
            <Text variant="small" color="muted">
              Noch offen
            </Text>
            <ChipRow label="Offene Projekte">
              {props.projects.map((project) => (
                <Chip
                  key={project.key}
                  label={
                    [project.values.name, project.values.grade].filter(Boolean).join(' · ') ||
                    project.title
                  }
                  hold={project.color}
                  disabled={props.full}
                  hint={hint}
                  accessibilityLabel={`Projekt ${project.title} weiterführen`}
                  onPress={() => props.onAdd(project.values)}
                  testID={`routes-project-${project.key}`}
                />
              ))}
            </ChipRow>
          </Stack>
        ) : null}
        <ChipRow label="Grad">
          {gradeChoices(props.sportKey, props.around).map((grade) => (
            <Chip
              key={grade}
              label={grade}
              disabled={props.full}
              hint={hint}
              accessibilityLabel={`Route ${grade} anlegen`}
              onPress={() => props.onAdd({ grade })}
              testID={`routes-grade-${grade}`}
            />
          ))}
        </ChipRow>
        <ChipRow label="Farbe">
          {ROUTE_COLORS.map((color) => (
            <Chip
              key={color.key}
              label={color.label}
              hold={color.key}
              disabled={props.full}
              hint={hint}
              accessibilityLabel={`Route ${color.label} anlegen`}
              onPress={() => props.onAdd({ color: color.key })}
              testID={`routes-color-${color.key}`}
            />
          ))}
          <Chip
            label="Mehr …"
            icon="pencil"
            disabled={props.full}
            hint={hint}
            accessibilityLabel="Route mit Name anlegen"
            onPress={props.onMore}
            testID="routes-more"
          />
        </ChipRow>
      </Stack>
    </Surface>
  );
}

/** A row of chips that scrolls sideways, so grade and colour stay one line each on a phone. */
function ChipRow(props: { label: string; children: ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={props.label}
      contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
      keyboardShouldPersistTaps="handled"
    >
      {props.children}
    </ScrollView>
  );
}

/** The fixed widths of a row's controls, so every row lines up (Enrico 12.12.). */
const STEP_SIZE = 46;
const COUNT_WIDTH = 104;
const TOP_WIDTH = 92;

/**
 * One route in the list (spec 0161): „6A · Gelb“ (a tap opens „Route bearbeiten“) · its Notiz as
 * muted text, one line; ⋯ „Notiz hinzufügen“ / „Notiz ändern“ opens the one-line Notiz sheet.
 * Below the attempts with − / + and „Top“ (or „Flash“) as a
 * switch of the same height, in fixed columns; ↑ / ↓ and ⋯ on the right. No message after a tap:
 * the count changes in place (REQ-003).
 */
function RouteRow(props: {
  route: WorkoutRoute;
  index: number;
  last: boolean;
  best: boolean;
  readOnly: boolean;
  phone: boolean;
  onEdit: () => void;
  /** ⋯ „Notiz hinzufügen“ / „Notiz ändern“: the one-line Notiz sheet. */
  onNote: () => void;
  onStep: (delta: 1 | -1) => void;
  onTop: () => void;
  onMove: (toIndex: number) => void;
  onRemove: () => void;
}) {
  const theme = useTheme();
  const { route, index } = props;
  const title = routeTitle(route, index);
  const topped = isTopped(route);
  const other = topped ? undefined : routeResultLabel(route.result);
  const attempts = `${route.attempts} ${route.attempts === 1 ? 'Versuch' : 'Versuche'}`;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderTopWidth: index === 0 ? 0 : 1,
        borderTopColor: theme.colors.border,
      }}
      testID={`route-${route.id}`}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${title}${props.best ? ', Bestwert' : ''}`}
            accessibilityHint={props.readOnly ? undefined : 'Route bearbeiten'}
            disabled={props.readOnly}
            onPress={props.onEdit}
            testID={`route-edit-${route.id}`}
            style={(state) => {
              const { focused } = state as { focused?: boolean };
              return [
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  minHeight: 44,
                  flexShrink: 0,
                  // The name of a project shows whole unless a result or a Notiz stands beside it.
                  maxWidth: other || route.note ? '60%' : '100%',
                  opacity: state.pressed ? 0.7 : 1,
                },
                keyboardFocusRing(theme, focused),
              ];
            }}
          >
            <HoldDot color={route.color} size={16} />
            <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
              {title}
            </Text>
            {props.best ? <Icon name="trophy" size={14} color="accent" /> : null}
          </Pressable>
          {other ? (
            <Text color="muted" style={{ flexShrink: 0 }} testID={`route-result-${route.id}`}>
              {`· ${other}`}
            </Text>
          ) : null}
          {route.note ? (
            <Text
              color="muted"
              numberOfLines={1}
              style={{ flexShrink: 1 }}
              testID={`route-note-text-${route.id}`}
            >
              {`· ${route.note}`}
            </Text>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <IconButton
            icon="minus"
            size={STEP_SIZE}
            label={`Ein Versuch weniger für ${title}`}
            variant="soft"
            disabled={props.readOnly || route.attempts <= 0}
            onPress={() => props.onStep(-1)}
            testID={`route-less-${route.id}`}
          />
          <Text
            variant="bodyStrong"
            style={{
              width: COUNT_WIDTH,
              flexShrink: 0,
              textAlign: 'center',
              fontVariant: ['tabular-nums'],
            }}
            testID={`route-status-${route.id}`}
          >
            {attempts}
          </Text>
          <IconButton
            icon="plus"
            size={STEP_SIZE}
            label={`Ein Versuch mehr für ${title}`}
            variant="soft"
            disabled={props.readOnly || route.attempts >= ROUTE_ATTEMPTS_MAX}
            onPress={() => props.onStep(1)}
            testID={`route-more-${route.id}`}
          />
          <View style={{ width: TOP_WIDTH, flexShrink: 0, marginLeft: 16 }}>
            <Button
              label={route.result === 'flash' ? 'Flash' : 'Top'}
              variant={topped ? 'primary' : 'secondary'}
              full
              disabled={props.readOnly}
              accessibilityLabel={`Top für ${title}${topped ? ', an' : ', aus'}`}
              onPress={props.onTop}
              testID={`route-top-${route.id}`}
            />
          </View>
        </View>
      </View>
      {props.readOnly ? null : (
        <View style={{ flexDirection: props.phone ? 'column' : 'row', alignItems: 'center' }}>
          {props.phone ? null : (
            <>
              <IconButton
                icon="chevron-up"
                label={`Route „${title}“ nach oben`}
                disabled={index === 0}
                onPress={() => props.onMove(index - 1)}
                testID={`route-up-${route.id}`}
              />
              <IconButton
                icon="chevron-down"
                label={`Route „${title}“ nach unten`}
                disabled={props.last}
                onPress={() => props.onMove(index + 1)}
                testID={`route-down-${route.id}`}
              />
            </>
          )}
          <Menu<'note' | 'edit' | 'up' | 'down' | 'remove'>
            trigger="icon"
            icon="ellipsis"
            label="Mehr"
            accessibilityLabel={`Mehr zu ${title}`}
            options={[
              { value: 'note' as const, label: route.note ? 'Notiz ändern' : 'Notiz hinzufügen' },
              { value: 'edit' as const, label: 'Route bearbeiten' },
              // On a phone ↑ / ↓ are here, so the row keeps its width for the controls.
              ...(props.phone
                ? [
                    { value: 'up' as const, label: 'Nach oben', disabled: index === 0 },
                    { value: 'down' as const, label: 'Nach unten', disabled: props.last },
                  ]
                : []),
              { value: 'remove' as const, label: 'Route entfernen' },
            ]}
            onChange={(action) => {
              if (action === 'note') props.onNote();
              else if (action === 'edit') props.onEdit();
              else if (action === 'remove') props.onRemove();
              else props.onMove(index + (action === 'up' ? -1 : 1));
            }}
            testID={`route-menu-${route.id}`}
          />
        </View>
      )}
    </View>
  );
}
