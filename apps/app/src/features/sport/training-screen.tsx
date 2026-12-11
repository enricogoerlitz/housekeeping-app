import {
  discardWorkout,
  startGroupTraining,
  useCurrentMemberId,
  useHousehold,
  useRunningWorkout,
  useSportTypes,
  useWorkout,
  useWorkouts,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  elapsedS,
  finishMinutes,
  forgottenSuggestion,
  forgottenText,
  formatDuration,
  genitive,
  groupPartners,
  hasLink,
  restFor,
  setCountdownLabel,
  startPartnerRest,
  timerClock,
  timerState,
  usesExercises,
  usesRoutes,
  workoutTitle,
  type Workout,
  type WorkoutExercise,
} from '@housekeeping/core';
import {
  BigDigits,
  Button,
  EmptyState,
  Icon,
  IconButton,
  keyboardFocusRing,
  Notice,
  Row,
  SPORT_THEME_ID,
  Stack,
  Text,
  ThemeProvider,
  useBottomInset,
  useBreakpoint,
  useTheme,
  useWakeLock,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSettings } from '@/lib/settings';
import { usePageParams } from '@/lib/url-state';

import { CaptureSection } from './capture-section';
import { GroupExercises, GroupPeople, PartnerRestChip, useGroupRests } from './group-training';
import { firstName, useMemberNames } from './sport-labels';
import { useTogether } from './together';
import { tellRefusal, useTrainingChange } from './training-change';
import { TrainingFinish } from './training-finish';
import { useTrainingStart, workoutAskHref, workoutHref } from './training-start';
import { TIMER_PATH, useSportTimer, useTimerNow } from './timer-context';
import { useDarkBrowserChrome } from './timer-screen';
import { WorkoutExercises } from './workout-exercises';
import { WorkoutRoutes } from './workout-routes';

/** The width of the Trainingsmodus on tablets and desktops. */
const TRAINING_MAX_WIDTH = 720;

/** „18:52“ in the device's time. */
export function clockTime(iso: string): string {
  const date = new Date(iso);
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * The Trainingsmodus (spec 0132, REQ-002): a page without the tab bar, always Volt dark, the screen
 * stays on. `/sport/training?id=<id>`, without `id` my running training (Entscheidung 20).
 */
export function TrainingScreen() {
  return (
    <ThemeProvider themeId={SPORT_THEME_ID} mode="dark">
      <TrainingView />
    </ThemeProvider>
  );
}

function TrainingView() {
  const { params } = usePageParams('training');
  const running = useRunningWorkout();
  const addressed = useWorkout(params.id);
  const workout = params.id ? addressed : running;
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const bottom = useBottomInset(16);
  const { isPhone } = useBreakpoint();
  const start = useTrainingStart();
  useDarkBrowserChrome(theme.colors.bg);
  const live = workout?.status === 'running';
  useWakeLock(live);
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/sport'));

  const gutter = isPhone ? theme.shape.gutter : 36;
  return (
    <View
      testID="training"
      style={{
        flex: 1,
        backgroundColor: theme.colors.bg,
        paddingTop: insets.top + 8,
        paddingHorizontal: gutter,
      }}
    >
      <View style={{ flex: 1, width: '100%', maxWidth: TRAINING_MAX_WIDTH, alignSelf: 'center' }}>
        {workout && live ? (
          <LiveTraining
            key={`${workout.id}:${params.fertig ?? ''}:${params.dauer ?? ''}`}
            workout={workout}
            finishing={params.fertig === '1'}
            minutes={params.dauer}
            bottom={bottom}
            onLeave={leave}
          />
        ) : (
          <Stack gap={8} style={{ flex: 1 }}>
            <Row style={{ minHeight: 44 }}>
              <IconButton
                icon="chevron-left"
                label="Zurück"
                variant="soft"
                onPress={leave}
                testID="training-leave"
              />
            </Row>
            <EmptyState
              icon="play"
              title="Kein laufendes Training"
              text="Starte ein Training, dann erfasst du hier deine Sätze."
              testID="training-none"
            >
              <Stack gap={8}>
                <Button
                  label="Training starten"
                  icon="play"
                  onPress={() => start.open()}
                  testID="training-none-start"
                />
                {workout ? (
                  <Button
                    label="Zum Training"
                    variant="secondary"
                    onPress={() => router.replace(workoutHref(workout.id))}
                    testID="training-none-view"
                  />
                ) : null}
              </Stack>
            </EmptyState>
          </Stack>
        )}
      </View>
    </View>
  );
}

function LiveTraining(props: {
  workout: WorkoutListItem;
  finishing: boolean;
  minutes: number | undefined;
  bottom: number;
  onLeave: () => void;
}) {
  const { workout } = props;
  const router = useRouter();
  const theme = useTheme();
  const timer = useSportTimer();
  const sportTypes = useSportTypes();
  const workouts = useWorkouts();
  const change = useTrainingChange(workout.id);
  const now = useTimerNow(true);
  // `fertig=1` comes from „Fertig um 18:52“ on „Heute“; without a ticked set it has no `dauer`.
  const [finish, setFinish] = useState<{ minutes: number | undefined } | undefined>(() =>
    props.finishing ? { minutes: props.minutes } : undefined,
  );
  const title = workoutTitle(workout, sportTypes);
  const readOnly = workout.memberId === null;
  const exercises = usesExercises(workout, sportTypes);
  // Spec 0144, Entscheidung 2: a training with Routen shows them, beside exercises too.
  const routes = usesRoutes(workout, sportTypes);
  const forgotten = forgottenSuggestion(workout, now);

  const settings = useSettings();
  const me = useCurrentMemberId();
  const together = useTogether();
  const several = useHousehold().memberIds.length > 1;

  // Spec 0143, REQ-007: the running trainings of the group, mine first, and its plans of today.
  const partners = groupPartners(workout, workouts);
  const group = groupOrder([workout, ...partners.filter((p) => p.status === 'running')], me);
  const grouped = group.length > 1;
  const plans = partners.filter(
    (partner) => partner.status === 'planned' && partner.date === workout.date,
  );
  const groupRests = useGroupRests(grouped ? group : [], now);

  const run = timer.run;
  // The rest („Pause 1:12“) or, spec 0144 AC-033, a Satz-Countdown („Gleich: Plank 0:05“).
  const rest =
    run && run.mode === 'rest' && !timerState(run, now).finished
      ? `Pause ${timerClock(timerState(run, now).remainingMs)}`
      : run
        ? setCountdownLabel(run, now)
        : undefined;

  // REQ-008: a ticked set starts the rest of its person: mine (or alone) the timer of spec 0131,
  // another person's beside it on this device (AC-029).
  const tickFor = (owner: Workout, exercise: WorkoutExercise) => {
    const restS = restFor(workouts, owner, exercise);
    if (!grouped || owner.memberId === me || owner.memberId === null) {
      timer.startRest(restS, {
        open: false,
        source: { workoutId: owner.id, exerciseId: exercise.id },
      });
      return;
    }
    settings.update({
      timerRests: startPartnerRest(
        settings.timerRests,
        { memberId: owner.memberId, workoutId: owner.id },
        restS,
        Date.now(),
      ),
    });
  };
  const tick = (exercise: WorkoutExercise) => tickFor(workout, exercise);
  const timerLine = groupRests.find((line) => line.timer);

  if (finish) {
    return (
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: props.bottom + 24 }}
        keyboardShouldPersistTaps="handled"
      >
        <TrainingFinish
          workout={workout}
          minutes={finish.minutes}
          partners={group.filter((other) => other.id !== workout.id)}
          onBack={() => setFinish(undefined)}
          // Spec 0136, REQ-008: without a Termin the page asks to enter it in the calendar.
          onSaved={() =>
            router.replace(hasLink(workout) ? workoutHref(workout.id) : workoutAskHref(workout.id))
          }
        />
      </ScrollView>
    );
  }

  const clock = formatDuration(elapsedS(workout, now));
  return (
    <View style={{ flex: 1 }}>
      <Row justify="space-between" gap={8} style={{ minHeight: 44 }}>
        <IconButton
          icon="chevron-left"
          label="Zurück"
          hint="Das Training läuft weiter"
          variant="soft"
          onPress={props.onLeave}
          testID="training-leave"
        />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text variant="bodyStrong" numberOfLines={1} testID="training-title">
            {partners.length > 0 ? `${title} · gemeinsam` : title}
          </Text>
          <Row gap={6}>
            <Icon name="circle-dot" size={12} color="accent" />
            <Text
              variant="smallStrong"
              color="accent"
              style={{ fontVariant: ['tabular-nums'] }}
              testID="training-clock"
            >
              {clock}
            </Text>
          </Row>
        </View>
        <Button
          label="Fertig"
          variant="secondary"
          size="sm"
          disabled={readOnly}
          onPress={() => setFinish({ minutes: finishMinutes(workout, Date.now()) })}
          testID="training-finish"
        />
      </Row>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: 12, paddingBottom: props.bottom + 24, gap: 16 }}
        keyboardShouldPersistTaps="handled"
      >
        {/* Always there and as high as the chip: the rest and „wird gesendet“ come and go with
            every tap, and the sets below must not move under the thumb. */}
        {grouped ? <GroupPeople workouts={group} /> : null}
        <View style={{ minHeight: 44, justifyContent: 'center' }}>
          <Row gap={10} wrap>
            {grouped ? (
              <>
                {groupRests.map((line) =>
                  line.timer ? (
                    <RestChip
                      key={line.memberId}
                      label={line.text}
                      onPress={() => router.push(TIMER_PATH)}
                    />
                  ) : (
                    <PartnerRestChip
                      key={line.memberId}
                      text={line.text}
                      testID={`training-rest-${line.memberId}`}
                    />
                  ),
                )}
                {/* A Satz-Countdown or a timer of no one in the group stays as it was. */}
                {rest && !timerLine ? (
                  <RestChip label={rest} onPress={() => router.push(TIMER_PATH)} />
                ) : null}
              </>
            ) : rest ? (
              <RestChip label={rest} onPress={() => router.push(TIMER_PATH)} />
            ) : null}
            {workout.sync === 'pending' ? (
              <Text variant="small" color="muted" testID="training-sync">
                wird gesendet
              </Text>
            ) : null}
          </Row>
        </View>
        {workout.sync === 'rejected' ? (
          <Notice
            icon="circle-alert"
            text="Nicht gespeichert: Der Server hat diesen Stand abgelehnt."
            action={
              <Button
                label="Verwerfen"
                variant="secondary"
                size="sm"
                onPress={() => discardWorkout(workout.id)}
                testID="training-discard"
              />
            }
            testID="training-rejected"
          />
        ) : null}
        {forgotten ? (
          <Notice
            icon="clock"
            text={forgottenText(
              forgotten,
              forgotten.endAt ? clockTime(forgotten.endAt) : undefined,
            )}
            action={
              <Button
                label={forgotten.endAt ? `Fertig um ${clockTime(forgotten.endAt)}` : 'Fertig'}
                variant="secondary"
                size="sm"
                onPress={() =>
                  setFinish({
                    minutes:
                      forgotten.durationS === undefined
                        ? undefined
                        : Math.round(forgotten.durationS / 60),
                  })
                }
                testID="training-forgotten-finish"
              />
            }
            testID="training-forgotten"
          />
        ) : null}

        {plans.map((plan) => (
          <PlannedPartner key={plan.id} plan={plan} />
        ))}

        {routes ? (
          <WorkoutRoutes workout={workout} mode="live" readOnly={readOnly} onChange={change} />
        ) : null}
        {exercises && grouped ? (
          <GroupExercises workouts={group} onTicked={tickFor} />
        ) : exercises ? (
          <WorkoutExercises
            workout={workout}
            mode="live"
            readOnly={readOnly}
            onChange={change}
            onTicked={tick}
          />
        ) : routes ? null : (
          <View style={{ alignItems: 'center', paddingVertical: 24 }}>
            <BigDigits color={theme.colors.accent} accessibilityLabel={`Läuft seit ${clock}`}>
              {clock}
            </BigDigits>
          </View>
        )}

        {/* REQ-006: from the Trainingsmodus too, while someone is not there yet. */}
        {several && !readOnly && together.candidates(workout).length > 0 ? (
          <Row>
            <Button
              label="Gemeinsam trainieren"
              icon="users"
              variant="secondary"
              size="sm"
              onPress={() => together.trainTogether(workout, { here: true })}
              testID="training-together"
            />
          </Row>
        ) : null}

        <CaptureSection workout={workout} readOnly={readOnly} testID="training-capture" />
      </ScrollView>
    </View>
  );
}

/** Mine first, then the others in their order (Entscheidung 9). */
function groupOrder<T extends Workout>(workouts: readonly T[], me: string): T[] {
  const mine = workouts.filter((workout) => workout.memberId === me);
  return [...mine, ...workouts.filter((workout) => workout.memberId !== me)];
}

/** REQ-007: „Nadjas Training ist geplant“ with „Starten“: it runs from now, in the group. */
function PlannedPartner(props: { plan: WorkoutListItem }) {
  const names = useMemberNames();
  const name = props.plan.memberId ? (names[props.plan.memberId] ?? '') : '';
  return (
    <Notice
      icon="calendar-days"
      text={`${genitive(firstName(name))} Training ist geplant`}
      action={
        <Button
          label="Starten"
          icon="play"
          variant="secondary"
          size="sm"
          onPress={() => {
            try {
              startGroupTraining(props.plan.id);
            } catch (caught) {
              tellRefusal(caught, 'Das Training ließ sich nicht starten.');
            }
          }}
          testID={`training-plan-start-${props.plan.id}`}
        />
      }
      testID={`training-plan-${props.plan.id}`}
    />
  );
}

/** „Pause 1:12“ or „Plank 0:42“; opens the full timer. */
function RestChip(props: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      testID="training-rest"
      accessibilityRole="button"
      accessibilityLabel={`${props.label}, Timer öffnen`}
      onPress={props.onPress}
      style={(state) => {
        const { focused } = state as { focused?: boolean };
        return [
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            minHeight: 44,
            paddingHorizontal: 14,
            borderRadius: theme.shape.radius.chip,
            borderWidth: 1,
            borderColor: theme.colors.accent,
            backgroundColor: theme.colors.accentSoft,
            opacity: state.pressed ? 0.8 : 1,
          },
          keyboardFocusRing(theme, focused),
        ];
      }}
    >
      <Icon name="timer" size={16} color="accent" />
      <Text variant="smallStrong" color="accent" style={{ fontVariant: ['tabular-nums'] }}>
        {props.label}
      </Text>
    </Pressable>
  );
}
