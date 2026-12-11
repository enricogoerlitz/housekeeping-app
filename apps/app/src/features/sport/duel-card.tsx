import { useSportColors, useToday, type WorkoutListItem } from '@housekeeping/api';
import {
  duelRows,
  duelTitle,
  formatShortDate,
  formatVolume,
  isoWeekday,
  minutesText,
  recentBestItems,
  RECENT_BEST_DAYS,
  streakText,
  weekdayShortName,
  type Id,
} from '@housekeeping/core';
import {
  Icon,
  ListRow,
  List,
  personColor,
  PersonDot,
  Row,
  Stack,
  Surface,
  Text,
  useTheme,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { firstName } from './sport-labels';
import { workoutHref } from './training-start';

/** The size of a day of the grid. */
const DAY_HEIGHT = 26;

/**
 * „Duell · KW 50“ (spec 0137, REQ-001 to REQ-003): per person shown, in her colour, the trainings
 * of the week big, minutes and volume, the Wochenserie, the comparison with her own last week, and
 * a grid Monday to Sunday. One person: „Meine Woche“. No lead of one over the other
 * (Entscheidung 5).
 */
export function DuelCard(props: {
  workouts: readonly WorkoutListItem[];
  shown: Id[];
  me: Id;
  names: Record<string, string>;
}) {
  const today = useToday();
  const colors = useSportColors();
  const theme = useTheme();
  const rows = duelRows(props.workouts, props.shown, today);
  const todayIndex = isoWeekday(today) - 1;
  return (
    <Surface padding={18} style={{ flexGrow: 1 }} testID="sport-duel">
      <Stack gap={16}>
        <Text variant="sectionLabel" color="muted" heading testID="sport-duel-title">
          {duelTitle(props.shown, props.me, props.names, today)}
        </Text>
        {/* Two people side by side without wrapping: a wrapping row measures wrapped text too short. */}
        <View
          style={{
            flexDirection: 'row',
            flexWrap: rows.length > 2 ? 'wrap' : 'nowrap',
            columnGap: 24,
            rowGap: 16,
          }}
        >
          {rows.map((row) => {
            const name = props.names[row.memberId] ?? '';
            const streak = streakText(row.streak);
            const details = [
              // Spec 0155, AC-024: no „0 min“ when nothing says how long it took.
              row.week.minutes > 0 ? minutesText(row.week.minutes) : undefined,
              row.week.volumeKg > 0 ? `Volumen ${formatVolume(row.week.volumeKg)}` : undefined,
            ].filter(Boolean);
            return (
              <View
                key={row.memberId}
                style={rows.length > 2 ? { gap: 4, width: 150 } : { gap: 4, flex: 1, minWidth: 0 }}
                testID={`sport-duel-${row.memberId}`}
              >
                <Row gap={8} align="center">
                  <PersonDot color={colors[row.memberId] ?? ''} />
                  <Text variant="bodyStrong">{name}</Text>
                </Row>
                <Row gap={6} align="baseline">
                  <Text
                    variant="display"
                    style={{ fontVariant: ['tabular-nums'] }}
                    testID={`sport-duel-${row.memberId}-count`}
                  >
                    {String(row.week.trainings)}
                  </Text>
                  <Text variant="bodyStrong" color="muted">
                    {row.week.trainings === 1 ? 'Training' : 'Trainings'}
                  </Text>
                </Row>
                <Text variant="small" testID={`sport-duel-${row.memberId}-numbers`}>
                  {details.join(' · ')}
                </Text>
                {streak ? (
                  <Row gap={4} align="center">
                    <Icon name="flame" size={15} color="due" />
                    <Text
                      variant="small"
                      color="muted"
                      testID={`sport-duel-${row.memberId}-streak`}
                    >
                      {streak}
                    </Text>
                  </Row>
                ) : null}
                {row.change ? (
                  <Text variant="small" color="muted" testID={`sport-duel-${row.memberId}-change`}>
                    {row.change}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
        {/* The grid: the weekdays, then a row of days per person. */}
        <View style={{ gap: 6 }} testID="sport-duel-grid">
          <Row gap={4} align="center">
            {rows.length > 1 ? <View style={{ width: NAME_WIDTH, flexShrink: 0 }} /> : null}
            {[1, 2, 3, 4, 5, 6, 7].map((weekday) => (
              <Text key={weekday} variant="small" color="muted" align="center" style={{ flex: 1 }}>
                {weekdayShortName(weekday)}
              </Text>
            ))}
          </Row>
          {rows.map((row) => {
            const fill = personColor(colors[row.memberId] ?? '', theme.mode) ?? theme.colors.accent;
            const trained = row.week.days
              .map((on, index) => (on ? weekdayShortName(index + 1) : undefined))
              .filter(Boolean);
            const name = props.names[row.memberId] ?? '';
            return (
              <View
                key={row.memberId}
                accessible
                accessibilityLabel={`${name}: ${trained.length > 0 ? trained.join(', ') : 'noch kein Training'}`}
                style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}
              >
                {rows.length > 1 ? (
                  <Text
                    variant="small"
                    numberOfLines={1}
                    style={{ width: NAME_WIDTH, flexShrink: 0 }}
                  >
                    {firstName(name)}
                  </Text>
                ) : null}
                {row.week.days.map((on, index) => (
                  <View
                    key={index}
                    testID={`sport-duel-day-${row.memberId}-${index + 1}${on ? '-on' : ''}`}
                    style={{
                      flex: 1,
                      height: DAY_HEIGHT,
                      borderRadius: 7,
                      backgroundColor: on ? fill : theme.colors.surfaceSunken,
                      borderWidth: !on && index === todayIndex ? 1.5 : 0,
                      borderStyle: 'dashed',
                      borderColor: theme.colors.border,
                    }}
                  />
                ))}
              </View>
            );
          })}
        </View>
      </Stack>
    </Surface>
  );
}

const NAME_WIDTH = 64;

/**
 * „Neue Bestwerte“ (spec 0137, REQ-004): the three newest Bestwerte of the last 28 days of the
 * people shown; a tap opens the training. Without one: a short line on wider screens, nothing on
 * phones (`quietWhenEmpty`).
 */
export function RecentBestsCard(props: {
  workouts: readonly WorkoutListItem[];
  shown: Id[];
  names: Record<string, string>;
  quietWhenEmpty: boolean;
}) {
  const today = useToday();
  const router = useRouter();
  // Spec 0139, REQ-011: the Bestwerte of a Strecke („Schnellste 5 km“) stand among them.
  const bests = recentBestItems(props.workouts, props.shown, today);
  if (bests.length === 0 && props.quietWhenEmpty) return null;
  return (
    <Surface padding={18} style={{ flexGrow: 1 }} testID="sport-bests">
      <Stack gap={8}>
        <Text variant="sectionLabel" color="muted" heading>
          Neue Bestwerte
        </Text>
        {bests.length === 0 ? (
          <Text variant="small" color="muted" testID="sport-bests-empty">
            {`Noch keine neuen Bestwerte in den letzten ${RECENT_BEST_DAYS / 7} Wochen`}
          </Text>
        ) : (
          <List>
            {bests.map((best) => (
              <ListRow
                key={best.key}
                title={best.title}
                subtitle={[
                  best.value,
                  props.names[best.memberId] ?? '',
                  formatShortDate(best.workout.date),
                ].join(' · ')}
                leading={<Icon name="trophy" size={20} />}
                onPress={() => router.push(workoutHref(best.workout.id))}
                testID={`sport-best-${best.key}`}
              />
            ))}
          </List>
        )}
      </Stack>
    </Surface>
  );
}
