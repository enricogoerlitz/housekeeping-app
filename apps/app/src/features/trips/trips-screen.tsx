import {
  useTrips,
  useMembers,
  useMembersById,
  usePackingItems,
  usePackingListBags,
  useToday,
} from '@housekeeping/api';
import {
  packingProgress,
  parseTripPeriod,
  stripeHasPackingList,
  stripeLabel,
  tripDateTile,
  tripListSections,
  tripPeriodLabel,
  tripPeriodOptions,
  tripRowDetail,
  tripStripes,
  type TripStripe,
} from '@housekeeping/core';
import {
  Badge,
  Button,
  CreateButton,
  EmptyState,
  GroupLabel,
  Icon,
  List,
  ListRow,
  Menu,
  Screen,
  ScreenHeader,
  Row,
  Section,
  Text,
  useBreakpoint,
  useTheme,
} from '@housekeeping/ui';
import { Fragment } from 'react';
import { View } from 'react-native';

import { stripeWho } from '@/features/calendar/calendar-data';
import { stripeSurface, useStripeColors } from '@/features/calendar/calendar-parts';
import { useOnlineOnly } from '@/features/shell/offline';
import { useOriginBack, usePageParams } from '@/lib/url-state';

import { TripSheet } from './trip-sheet';
import { TripWindowHost, useTripWindow } from './trip-window';

/** "Alle Zeiträume" in the menu; the address then has no `zeitraum`. */
const ALL_PERIODS = 'alle';

/**
 * "Urlaub & Reisen" (spec 0010, AC-037; spec 0030, REQ-003; spec 0080), from "Verwalten":
 * "Kommend" earliest first, then "Vergangen" newest first, each under the months the trips start
 * in; the menu "Zeitraum" filters by year or month (`zeitraum` in the address). One row per trip
 * with a date tile in the stripe's colour, hatched for a draft. A tap opens the trip window over
 * the page (spec 0022, REQ-006); deleting happens there (spec 0054, REQ-006).
 */
export function TripsScreen() {
  const trips = useTrips();
  const members = useMembers();
  const membersById = useMembersById();
  const today = useToday();
  const listBags = usePackingListBags();
  const items = usePackingItems();
  const online = useOnlineOnly();
  const { isPhone } = useBreakpoint();
  const tripWindow = useTripWindow('reisen');
  const address = usePageParams('reisen');
  // "‹ Verwalten", or the page it was opened from with `von` (spec 0031, REQ-036).
  const back = useOriginBack(address.params.von, 'verwalten');
  const creating = address.params.fenster === 'neu-reise';

  const stripes = tripStripes(trips, members);
  const period = parseTripPeriod(address.params.zeitraum);
  const sections = tripListSections(stripes, today, period);
  // Without anything to come, "Kommend" says so in its place: after "Aktuell", before the past.
  const nothingUpcomingAt =
    period === undefined && !sections.some((section) => section.key === 'upcoming')
      ? sections.filter((section) => section.key === 'current').length
      : -1;
  const noUpcoming = (
    <Section title="Kommend" testID="trips-upcoming">
      <Text color="muted">Nichts geplant.</Text>
    </Section>
  );
  const periodOptions = tripPeriodOptions(stripes);
  const choosePeriod = (value: string) =>
    address.replace({ zeitraum: value === ALL_PERIODS ? undefined : value });

  const row = (stripe: TripStripe) => {
    const who = stripeWho(stripe, membersById);
    const own = new Set(
      listBags.filter((bag) => bag.tripId === stripe.tripId).map((bag) => bag.id),
    );
    const progress =
      own.size > 0 && stripeHasPackingList(stripe, listBags)
        ? packingProgress(items.filter((item) => own.has(item.listBagId)))
        : undefined;
    return (
      <ListRow
        key={stripe.key}
        testID={`trip-${stripe.tripId}`}
        title={
          <Row gap={8} align="center" wrap>
            <Text variant="rowTitle">{stripeLabel(stripe)}</Text>
            {stripe.draft ? (
              <Badge label="Entwurf" icon="pencil" testID={`trip-${stripe.tripId}-draft`} />
            ) : null}
          </Row>
        }
        accessibilityLabel={[
          stripeLabel(stripe),
          stripe.draft ? 'Entwurf' : undefined,
          tripRowDetail(stripe, who),
        ]
          .filter(Boolean)
          .join(', ')}
        subtitle={tripRowDetail(stripe, who)}
        leading={<DateTile stripe={stripe} />}
        trailing={
          progress ? (
            <View testID={`trip-${stripe.tripId}-packing`}>
              <Row gap={6} align="center">
                <Icon name="luggage" size={16} color="muted" />
                <Text variant="small" color="muted">
                  {progress.total > 0 && progress.packed === progress.total
                    ? 'alles gepackt ✓'
                    : `${progress.packed}/${progress.total} gepackt`}
                </Text>
              </Row>
            </View>
          ) : undefined
        }
        // Spec 0022, REQ-006: the trip window opens over "Reisen"; reading works offline. It
        // holds "Reise löschen" in its ⋯, so the row has no bin (spec 0054, REQ-006).
        onPress={() => tripWindow.open(stripe.tripId)}
      />
    );
  };

  return (
    <Screen
      testID="trips-screen"
      clearFab={false}
      header={
        <ScreenHeader
          title="Urlaub & Reisen"
          backLabel={back.label}
          onBack={back.back}
          right={
            <CreateButton
              label="Eintragen"
              disabled={online.disabled}
              hint={online.hint}
              onPress={() => address.open({ fenster: 'neu-reise' })}
              testID="trips-new"
            />
          }
        />
      }
    >
      {online.hint ? (
        <Text variant="small" color="warn" style={{ marginBottom: 12 }}>
          {online.hint}
        </Text>
      ) : null}
      {stripes.length === 0 ? (
        <EmptyState
          icon="calendar-off"
          title="Noch nichts eingetragen"
          text={`Tragt Reisen und Urlaub zu Hause ein, auch im Kalender durch Ziehen über die Tage.${isPhone ? ' Mit „+“ oben trägst du etwas ein.' : ''}`}
          testID="trips-empty"
        />
      ) : (
        <>
          <View style={{ alignItems: 'flex-start', marginBottom: 16 }}>
            <Menu<string>
              label={tripPeriodLabel(period)}
              accessibilityLabel={`Zeitraum: ${tripPeriodLabel(period)}`}
              icon="calendar-days"
              options={periodOptions.map((option) => ({
                value: option.value ?? ALL_PERIODS,
                label: option.label,
              }))}
              value={period ?? ALL_PERIODS}
              onChange={choosePeriod}
              testID="trips-period"
            />
          </View>
          {sections.length === 0 ? (
            <EmptyState
              icon="calendar-off"
              title="Nichts in diesem Zeitraum."
              testID="trips-period-empty"
            >
              <Button
                label="Alle Zeiträume"
                variant="ghost"
                onPress={() => choosePeriod(ALL_PERIODS)}
                testID="trips-period-all"
              />
            </EmptyState>
          ) : null}
          {sections.map((section, index) => (
            <Fragment key={section.key}>
              {/* "Kommend" stands after "Aktuell", also with nothing planned (finding 45). */}
              {index === nothingUpcomingAt ? noUpcoming : null}
              <Section title={section.title} testID={`trips-${section.key}`}>
                {section.months.map((month) => (
                  <View key={month.key} testID={`trips-month-${month.key}`}>
                    <GroupLabel>{month.title}</GroupLabel>
                    <List testID={section.key === 'past' ? undefined : `trips-list-${month.key}`}>
                      {month.stripes.map(row)}
                    </List>
                  </View>
                ))}
              </Section>
            </Fragment>
          ))}
          {nothingUpcomingAt === sections.length ? noUpcoming : null}
        </>
      )}
      {creating ? <TripSheet onClose={() => address.close({ fenster: undefined })} /> : null}
      <TripWindowHost page="reisen" />
    </Screen>
  );
}

/**
 * The date tile of a row (spec 0030, AC-011): weekday and day of the start ("SA" over "12") on the
 * stripe's soft colour with its edge on the left, hatched for a draft (AC-018).
 */
function DateTile(props: { stripe: TripStripe }) {
  const theme = useTheme();
  const membersById = useMembersById();
  const colors = useStripeColors(props.stripe, membersById);
  const tile = tripDateTile(props.stripe.from);
  return (
    <View
      testID={`trip-${props.stripe.tripId}-tile`}
      style={{
        width: 44,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: theme.shape.radius.control,
        borderLeftWidth: 3,
        borderLeftColor: colors.edge,
        ...stripeSurface(colors, props.stripe.draft),
      }}
    >
      <Text variant="caption" color="muted">
        {tile.weekday}
      </Text>
      <Text variant="bodyStrong">{tile.day}</Text>
    </View>
  );
}
