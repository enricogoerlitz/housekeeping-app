import { overviewNav, type ISODate } from '@housekeeping/core';
import { Button, IconButton, Text } from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';

/** Opens the calendar in the week of `date`, showing that day (plan decision 12). */
export function useOpenCalendarAt() {
  const router = useRouter();
  return (date: ISODate) => router.navigate({ pathname: '/kalender', params: { tag: date } });
}

/** The range keeps one width, so ‹ › and "Heute" never move when paging (AC-009). */
const RANGE_WIDTH = 176;
/**
 * Spec 0208, REQ-011 (A13-03): below this window width (a small phone, or large type on Android,
 * which narrows the page) the range takes its short form, so "‹" and "›" stay whole.
 */
const NARROW_WINDOW = 360;
const SHORT_RANGE_WIDTH = 96;

/**
 * [Heute] ‹ "Sa 21.11. – Fr 27.11." › (spec 0020, REQ-002): "Heute" has a fixed place left of ‹
 * and can be tapped on every day but today (spec 0071, AC-022); ‹ › go seven days (AC-002).
 * Phone: "Heute" at the left edge, the range with ‹ › at the right.
 */
export function OverviewNav(props: {
  shown: ISODate;
  today: ISODate;
  onPage: (steps: number) => void;
  onToday: () => void;
  /** Phone: its own row spanning the page. */
  row: boolean;
}) {
  const nav = overviewNav(props.shown, props.today);
  const narrow = useWindowDimensions().width < NARROW_WINDOW;
  return (
    <View
      testID="today-week-nav"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: props.row ? 'space-between' : 'flex-end',
        gap: 4,
        marginBottom: props.row ? 6 : 0,
      }}
    >
      <Button
        label="Heute"
        variant="secondary"
        size="sm"
        disabled={!nav.todayActive}
        hint={nav.todayActive ? 'Zurück zu heute' : undefined}
        onPress={props.onToday}
        testID="today-week-today"
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <IconButton
          icon="chevron-left"
          label="Vorige 7 Tage"
          onPress={() => props.onPage(-1)}
          testID="today-week-prev"
        />
        <View
          accessible
          accessibilityLabel={nav.a11yLabel}
          style={{ width: narrow ? SHORT_RANGE_WIDTH : RANGE_WIDTH, alignItems: 'center' }}
        >
          <Text variant="smallStrong" numberOfLines={1} testID="today-range">
            {narrow ? nav.shortLabel : nav.label}
          </Text>
        </View>
        <IconButton
          icon="chevron-right"
          label="Nächste 7 Tage"
          onPress={() => props.onPage(1)}
          testID="today-week-next"
        />
      </View>
    </View>
  );
}
