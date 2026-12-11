import { useWorkouts } from '@housekeeping/api';
import {
  addRoute,
  gradeChoices,
  isTopped,
  newRouteBests,
  nextRouteGrade,
  removeRoute,
  restoreRoute,
  ROUTE_COLORS,
  routeAttempt,
  routeStatusText,
  routeTitle,
  routeTop,
  ROUTES_MAX,
  routeValuesOf,
  updateRoute,
  type Workout,
  type WorkoutRoute,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  haptic,
  HoldDot,
  Icon,
  keyboardFocusRing,
  Notice,
  Row,
  Stack,
  Surface,
  Text,
  toast,
  useTheme,
} from '@housekeeping/ui';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { RouteEditor, type RouteEditorRequest } from './route-editor';
import type { TrainingChange } from './workout-exercises';

/**
 * The Routen of a training (spec 0144, REQ-003, REQ-005): in the Trainingsmodus (`live`) „Nächste
 * Route“ with grade and colour chips (one tap adds a route), and per open route „Versuch“ and
 * „Top“; on the page of a training the list with „Route hinzufügen“. A tap on a route opens „Route
 * bearbeiten“. The newest route stands first (Entscheidung 7). `readOnly` for a former member.
 */
export function WorkoutRoutes(props: {
  workout: Workout;
  mode: 'live' | 'review';
  readOnly: boolean;
  onChange: TrainingChange;
}) {
  const { workout } = props;
  const workouts = useWorkouts();
  const [editing, setEditing] = useState<{ request: RouteEditorRequest; opening: number }>();
  const [editorVisible, setEditorVisible] = useState(false);
  const routes = workout.routes;
  const bests = useMemo(
    () => new Set(newRouteBests(workouts, workout).map((best) => best.routeId)),
    [workouts, workout],
  );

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

  const open = (request: RouteEditorRequest) => {
    setEditing((before) => ({ request, opening: (before?.opening ?? 0) + 1 }));
    setEditorVisible(true);
  };
  const full = routes.length >= ROUTES_MAX;
  const add = (values: { grade?: string; color?: string }) => {
    props.onChange((current) => addRoute(current, values, crypto.randomUUID()));
  };
  const remove = (route: WorkoutRoute, index: number) => {
    const restore = removeRoute(workout, route.id).removed;
    if (!restore) return;
    props.onChange((current) => removeRoute(current, route.id).workout);
    toast.show({
      message: `„${routeTitle(route, index)}“ entfernt`,
      actionLabel: 'Rückgängig',
      onAction: () => props.onChange((current) => restoreRoute(current, restore)),
    });
  };
  const live = props.mode === 'live';
  const shown = routes.map((route, index) => ({ route, index })).reverse();

  return (
    <Stack gap={12}>
      {live && !props.readOnly ? (
        <NextRoute
          sportKey={workout.sportKey}
          around={nextRouteGrade(workouts, workout)}
          full={full}
          onAdd={add}
          onMore={() => open({ sportKey: workout.sportKey })}
        />
      ) : null}
      {routes.length === 0 ? (
        <Text color="muted" testID="routes-empty">
          {live ? 'Tipp auf den Grad oder die Farbe deiner ersten Route.' : 'Keine Routen erfasst'}
        </Text>
      ) : (
        shown.map(({ route, index }) => (
          <RouteCard
            key={route.id}
            route={route}
            index={index}
            live={live}
            best={bests.has(route.id)}
            readOnly={props.readOnly}
            onAttempt={() => props.onChange((current) => routeAttempt(current, route.id))}
            onTop={() => {
              haptic('check');
              props.onChange((current) => routeTop(current, route.id));
            }}
            onEdit={() =>
              open({ sportKey: workout.sportKey, routeId: route.id, values: routeValuesOf(route) })
            }
          />
        ))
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
      {editing ? (
        <RouteEditor
          key={editing.opening}
          visible={editorVisible}
          request={editing.request}
          onClose={() => setEditorVisible(false)}
          onSave={(values) => {
            setEditorVisible(false);
            const { routeId } = editing.request;
            props.onChange((current) =>
              routeId
                ? updateRoute(current, routeId, values)
                : addRoute(current, values, crypto.randomUUID()),
            );
          }}
          onDelete={() => {
            setEditorVisible(false);
            const index = routes.findIndex((route) => route.id === editing.request.routeId);
            const route = routes[index];
            if (route) remove(route, index);
          }}
        />
      ) : null}
    </Stack>
  );
}

/** „Nächste Route“: one tap on a grade or a colour adds an open route (AC-009, Entscheidung 8). */
function NextRoute(props: {
  sportKey: string;
  around: string | undefined;
  full: boolean;
  onAdd: (values: { grade?: string; color?: string }) => void;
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

function RouteCard(props: {
  route: WorkoutRoute;
  index: number;
  live: boolean;
  best: boolean;
  readOnly: boolean;
  onAttempt: () => void;
  onTop: () => void;
  onEdit: () => void;
}) {
  const theme = useTheme();
  const { route } = props;
  const title = routeTitle(route, props.index);
  const status = routeStatusText(route);
  const topped = isTopped(route);
  return (
    <Surface
      testID={`route-${route.id}`}
      style={props.best ? { borderWidth: 2, borderColor: theme.colors.accent } : undefined}
    >
      <Stack gap={12}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title}: ${status}${props.best ? ', Bestwert' : ''}`}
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
                gap: 10,
                minHeight: 44,
                opacity: state.pressed ? 0.7 : 1,
              },
              keyboardFocusRing(theme, focused),
            ];
          }}
        >
          <HoldDot color={route.color} size={18} />
          <Text variant="cardTitle" style={{ flex: 1 }} numberOfLines={2}>
            {title}
          </Text>
          <View style={{ alignItems: 'flex-end' }}>
            <Text
              variant="smallStrong"
              color={topped ? 'accent' : 'muted'}
              testID={`route-status-${route.id}`}
            >
              {status}
            </Text>
            {props.best ? (
              <Row gap={4}>
                <Icon name="trophy" size={14} color="accent" />
                <Text variant="small" color="accent" testID={`route-best-${route.id}`}>
                  Bestwert
                </Text>
              </Row>
            ) : null}
          </View>
        </Pressable>
        {props.live && !props.readOnly && route.result === undefined ? (
          <Row gap={10}>
            <View style={{ flex: 1 }}>
              <Button
                label="Versuch"
                icon="plus"
                variant="secondary"
                full
                accessibilityLabel={`Versuch für ${title}`}
                onPress={props.onAttempt}
                testID={`route-attempt-${route.id}`}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                label="Top"
                icon="check"
                full
                accessibilityLabel={`Top für ${title}`}
                onPress={props.onTop}
                testID={`route-top-${route.id}`}
              />
            </View>
          </Row>
        ) : null}
      </Stack>
    </Surface>
  );
}
