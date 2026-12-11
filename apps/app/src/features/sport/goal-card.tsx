import { useSportColors, useToday, useWorkouts } from '@housekeeping/api';
import {
  FORMER_MEMBER,
  goalClosedText,
  goalProgressText,
  goalStreakText,
  goalTitle,
  hasDistance,
  isFormerGoal,
  projectionText,
  trendText,
  type ShownGoal,
} from '@housekeeping/core';
import { GoalBar, Icon, PersonDot, Row, Stack, Surface, Text } from '@housekeeping/ui';
import { Pressable, View } from 'react-native';

/** Said under a km goal while no training of the household has a distance (AC-026). */
export const NO_DISTANCE_TEXT = 'Noch keine Strecke erfasst';

/** Whose goal: the person, „Gemeinsam“, or „Ehemaliges Mitglied“ (REQ-004, REQ-014). */
export function goalOwnerText(shown: ShownGoal, names: Record<string, string>): string {
  if (shown.goal.shared) return 'Gemeinsam';
  if (isFormerGoal(shown.goal)) return FORMER_MEMBER;
  return names[shown.goal.memberId ?? ''] ?? '';
}

/**
 * One goal (spec 0138, REQ-007 to REQ-010): its title, whose it is, the bar with a part per
 * person, „2 von 3 · noch 4 Tage“, and below the Serie, the Hochrechnung, the trend or why it is
 * closed. A tap opens it.
 */
export function GoalCard(props: {
  shown: ShownGoal;
  names: Record<string, string>;
  memberIds: readonly string[];
  /** Whose goal it is, when goals of several people stand together. */
  withOwner: boolean;
  onPress: () => void;
}) {
  const today = useToday();
  const workouts = useWorkouts();
  const colors = useSportColors();
  const { goal, progress, state } = props.shown;
  const title = goalTitle(goal);
  const value = goalProgressText(goal, progress, today);
  const closed = goalClosedText(goal, progress, state);
  const reachedRecently = state === 'reached';
  const lines = [
    closed,
    progress.kind === 'period' && goal.kind === 'frequency'
      ? goalStreakText(progress.streak, goal.period)
      : undefined,
    state === 'active' ? projectionText(goal, progress) : undefined,
    state === 'active' ? trendText(goal, progress) : undefined,
    goal.metric === 'km' && state !== 'upcoming' && !hasDistance(workouts)
      ? NO_DISTANCE_TEXT
      : undefined,
  ].filter((line): line is string => line !== undefined);
  const owner = goalOwnerText(props.shown, props.names);
  const ordered = (memberId: string | null) =>
    memberId === null ? props.memberIds.length : props.memberIds.indexOf(memberId);
  const segments =
    progress.kind === 'period'
      ? [...progress.segments]
          .sort((a, b) => ordered(a.memberId) - ordered(b.memberId))
          .map((segment) => ({
            key: segment.memberId ?? 'former',
            value: segment.value,
            color: segment.memberId ? colors[segment.memberId] : undefined,
            muted: segment.memberId === null,
          }))
      : [
          {
            key: goal.memberId ?? 'former',
            value: progress.current ?? 0,
            color: goal.memberId ? colors[goal.memberId] : undefined,
            muted: goal.memberId === null,
          },
        ];
  const max = progress.kind === 'period' ? progress.target : goal.target;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, props.withOwner ? owner : undefined, value, ...lines]
        .filter(Boolean)
        .join(', ')}
      onPress={props.onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
      testID={`goal-${goal.id}`}
    >
      <Surface>
        <Stack gap={10}>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              columnGap: 12,
              rowGap: 2,
            }}
          >
            <Text variant="bodyStrong" style={{ flexShrink: 1 }} testID={`goal-${goal.id}-title`}>
              {title}
            </Text>
            <Row gap={4} align="center">
              {reachedRecently ? <Icon name="check" size={16} color="success" /> : null}
              <Text
                variant="small"
                color="muted"
                style={{ fontVariant: ['tabular-nums'] }}
                testID={`goal-${goal.id}-value`}
              >
                {value}
              </Text>
            </Row>
          </View>
          {props.withOwner || goal.shared ? (
            <Row gap={6} align="center">
              {goal.shared ? (
                props.memberIds.map((memberId) => (
                  <PersonDot key={memberId} color={colors[memberId] ?? ''} />
                ))
              ) : goal.memberId ? (
                <PersonDot color={colors[goal.memberId] ?? ''} />
              ) : null}
              <Text variant="small" color="muted" testID={`goal-${goal.id}-owner`}>
                {owner}
              </Text>
            </Row>
          ) : null}
          {state === 'upcoming' ? null : (
            <GoalBar
              segments={segments}
              max={max}
              label={`${title}: ${value}`}
              testID={`goal-${goal.id}-bar`}
            />
          )}
          {lines.map((line) => (
            <Text key={line} variant="small" color="muted" testID={`goal-${goal.id}-line`}>
              {line}
            </Text>
          ))}
        </Stack>
      </Surface>
    </Pressable>
  );
}
