import {
  rateActivity,
  removeActivityPhoto,
  setActivityPhoto,
  toggleActivityFavorite,
  useActivity,
  useActivityKindsById,
  useCurrentMember,
  useHousehold,
  useMembers,
  useToday,
} from '@housekeeping/api';
import {
  activityImageContext,
  showsRoute,
  isWebUrl,
  visitsOf,
  type Activity,
  type Id,
  placeShareText,
} from '@housekeeping/core';
import {
  Button,
  EmptyState,
  Icon,
  IconButton,
  Menu,
  Row,
  Stack,
  Text,
  stickyTopStyle,
  useListDetailClose,
  useTheme,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, View } from 'react-native';

import { usePlanHistory } from '@/features/meal-plan/series-entries';
import { PlanPlaceSheet } from '@/features/meal-plan/plan-place-sheet';
import { RouteSheet } from '@/features/restaurants/route-sheet';
import { useClosedByWindow } from '@/features/shell/closed-by-window';
import { DetailPage, DetailTitle } from '@/features/shell/detail-page';
import { RememberButton } from '@/features/shell/corner-toggle';
import { FavoriteButton } from '@/features/shell/favorite-button';
import { MemberRatings } from '@/features/shell/member-ratings';
import { useOnlineOnly } from '@/features/shell/offline';
import { SelectionToggle, useSelectionMenuOption } from '@/features/shell/selection-toggle';
import { DetailPhotoBlock } from '@/features/shell/own-photo';
import { useDeletePlace } from '@/features/shell/use-delete-place';
import { VisitList, VisitsLine, useVisitsJump, type SectionRef } from '@/features/shell/visits';
import {
  ItemComments,
  RatingWithComments,
  useCommentLostWhenGone,
} from '@/features/comments/item-comments';
import { HomeActivityTrainings } from '@/features/sport/activity-trainings';
import { openLink } from '@/lib/open-link';
import { shareTarget, shareText } from '@/lib/share';
import { DetailColumns } from '@/features/shell/detail-columns';

import { ActivityFormSheet } from './activity-form';
import { useActivityIcon } from './activity-photo';
import { useSportNames } from './activity-sport-field';
import { activityVisitsLabel } from './labels';
import { toggleRemembered } from './remember';

/** The windows of an activity's detail; they stand in the address (spec 0019, REQ-013). */
export type ActivityWindow = 'bearbeiten' | 'einplanen';

export interface ActivityDetailProps {
  activityId: Id;
  /** Shows a back arrow (own page). */
  onBack?: () => void;
  /** The origin on the back link (spec 0019, REQ-006). */
  backLabel?: string;
  /** Shows a close button (next to the list on wide screens, spec 0024, REQ-008). */
  onClose?: () => void;
  /** The open window and how to open or close one (address of the page showing the detail). */
  window?: ActivityWindow;
  onWindow: (window: ActivityWindow | undefined) => void;
  /** After "Löschen": the grid or the list (spec 0024, REQ-010). */
  onDeleted: () => void;
  /** Opens another activity (after saving or for a duplicate). */
  onOpen: (activityId: Id) => void;
}

/**
 * One activity: photo, place, "Route" and "Webseite", rating and favourite per person, when it was
 * done, "Einplanen", "Bearbeiten" and ⋯ "Löschen" (spec 0004, AC-009–011, AC-015, AC-016, AC-020;
 * spec 0024).
 */
export function ActivityDetail(props: ActivityDetailProps) {
  const activity = useActivity(props.activityId);
  const router = useRouter();
  // Spec 0220 (Z15-02): a comment typed under it is named as it goes.
  useCommentLostWhenGone('activity', activity?.id, activity?.name);
  if (!activity) {
    return (
      <DetailPage
        onBack={props.onBack}
        backLabel={props.backLabel}
        title="Aktivität"
        tone="plan"
        testID="activity-screen"
      >
        <EmptyState
          icon="mountain"
          title="Aktivität nicht gefunden"
          text="Vielleicht gehört sie zu einem anderen Haushalt."
          testID="activity-not-found"
        >
          <Button
            label="Zu den Aktivitäten"
            icon="arrow-left"
            // Next to the list back to the grid, keeping search and filter.
            onPress={props.onClose ?? (() => router.replace('/erleben?ansicht=aktivitaeten'))}
            testID="activity-not-found-back"
          />
        </EmptyState>
      </DetailPage>
    );
  }
  return <ActivityDetailBody key={activity.id} activity={activity} {...props} />;
}

function ActivityDetailBody(props: ActivityDetailProps & { activity: Activity }) {
  const theme = useTheme();
  const closedByWindow = useClosedByWindow();
  const closeRef = useListDetailClose();
  const { activity } = props;
  const online = useOnlineOnly();
  const kindsById = useActivityKindsById();
  const icon = useActivityIcon(activity);
  const kind = activity.kindId === undefined ? undefined : kindsById[activity.kindId];
  const sportNames = useSportNames(activity.sportKeys);
  const me = useCurrentMember();
  const members = useMembers();
  const household = useHousehold();
  const entries = usePlanHistory();
  const today = useToday();
  const [routeOpen, setRouteOpen] = useState(false);
  const historySection: SectionRef = useRef(null);
  const jumpToHistory = useVisitsJump(historySection);
  const commentsSection: SectionRef = useRef(null);
  const jumpToComments = useVisitsJump(commentsSection);
  const remove = useDeletePlace('activity', activity, props.onDeleted);
  const selection = useSelectionMenuOption('activity', activity.id);

  const visits = visitsOf('activity', activity.id, entries, today);
  const isFavorite = activity.favoriteOf.includes(me.id);
  const hasSlot = household.mealSlots.length > 0;
  const place = [activity.placeName, activity.address].filter(Boolean).join(', ');
  const website =
    activity.websiteUrl && isWebUrl(activity.websiteUrl) ? activity.websiteUrl : undefined;
  const visitsLabel = activityVisitsLabel(visits);

  const favorite = (
    <FavoriteButton
      testID="activity-favorite"
      active={isFavorite}
      disabled={online.disabled}
      hint={online.hint}
      onPress={() => toggleActivityFavorite(activity.id)}
    />
  );
  // Heart = my favourite, bookmark = remembered by the household (spec 0041, AC-015).
  const remember = (
    <RememberButton
      testID="activity-remember-toggle"
      active={activity.remembered}
      disabled={online.disabled}
      hint={online.hint}
      onPress={() => toggleRemembered(activity)}
    />
  );
  // "Teilen" (spec 0047, REQ-001): only the link to the page; works offline.
  const share = () => void shareTarget({ kind: 'activity', id: activity.id });
  // Spec 0037 and review 0003 (B-06): editing is the pencil at the top right, as on a recipe. The
  // window opens without the keyboard (Nachklick 27.11., Ruckeln).
  const editButton = (
    <IconButton
      icon="pencil"
      size={44}
      label="Bearbeiten"
      disabled={online.disabled}
      hint={online.hint}
      onPress={() => props.onWindow('bearbeiten')}
      testID="activity-edit"
    />
  );
  // "Teilen" stands at the photo, so ⋯ holds "Löschen" (spec 0054, REQ-003) and, outside the
  // "Auswahlmodus", "Zur Auswahl hinzufügen" (spec 0070, AC-042).
  const more = (
    <Menu<'selection' | 'friends' | 'delete'>
      trigger="icon"
      icon="ellipsis"
      label="Mehr"
      accessibilityLabel={`Mehr zu ${activity.name}`}
      options={[
        ...(selection.option ? [selection.option] : []),
        { value: 'friends', label: 'Mit Freunden teilen' },
        { value: 'delete', label: 'Löschen', disabled: online.disabled, hint: online.hint },
      ]}
      onChange={(action) => {
        if (action === 'selection') selection.run();
        else if (action === 'friends') void shareText(placeShareText(activity));
        else remove();
      }}
      testID="activity-more"
    />
  );

  return (
    <DetailPage
      onBack={props.onBack}
      backLabel={props.backLabel}
      title={activity.name}
      titleTestID="activity-title"
      right={
        <Row gap={4}>
          {favorite}
          {remember}
          {editButton}
          {more}
        </Row>
      }
      tone="plan"
      testID="activity-screen"
    >
      <View testID="activity-detail">
        {props.onBack ? null : (
          <Row
            justify="space-between"
            style={{ marginBottom: 8, ...stickyTopStyle(Platform.OS, theme.colors.bg) }}
          >
            {props.onClose && !closedByWindow ? (
              <IconButton
                ref={closeRef}
                icon="x"
                label="Aktivität schließen"
                onPress={props.onClose}
                testID="activity-close"
              />
            ) : (
              <View />
            )}
            <Row gap={4}>
              {favorite}
              {remember}
              {editButton}
              {more}
            </Row>
          </Row>
        )}

        <DetailColumns
          ownPage={props.onBack !== undefined}
          main={
            <>
              <DetailPhotoBlock
                photoPath={activity.photoPath}
                name={activity.name}
                aiContext={activityImageContext(activity, kind?.name)}
                placeholderIcon={icon}
                onChange={(photo) => setActivityPhoto(activity.id, photo)}
                onRemove={() => removeActivityPhoto(activity.id)}
                onShare={share}
                corner={
                  <SelectionToggle
                    kind="activity"
                    itemId={activity.id}
                    name={activity.name}
                    overlay
                    testID="activity-selection"
                  />
                }
                testPrefix="activity"
              />

              <Stack gap={10} style={{ marginTop: 16, marginBottom: 24 }}>
                <DetailTitle testID="activity-title">{activity.name}</DetailTitle>
                {kind ? (
                  <Row gap={6}>
                    <Icon name={icon} size={16} color="muted" />
                    <Text variant="small" color="muted" testID="activity-kind">
                      {activity.remembered ? kind.name : `${kind.name} · nicht gemerkt`}
                    </Text>
                  </Row>
                ) : activity.remembered ? null : (
                  <Text variant="small" color="muted" testID="activity-kind">
                    Nicht gemerkt
                  </Text>
                )}
                {sportNames ? (
                  <Row gap={6}>
                    <Icon name="dumbbell" size={16} color="muted" />
                    <Text variant="small" color="muted" testID="activity-sports">
                      {sportNames}
                    </Text>
                  </Row>
                ) : null}
                {activity.description ? (
                  <Text selectable testID="activity-description">
                    {activity.description}
                  </Text>
                ) : null}
                {place ? (
                  <Row gap={6} align="flex-start">
                    <Icon name="map-pin" size={16} color="muted" />
                    <Text
                      variant="small"
                      color="muted"
                      style={{ flexShrink: 1 }}
                      testID="activity-place"
                    >
                      {place}
                    </Text>
                  </Row>
                ) : null}
                {/* Without a visit "Besuche" below says so, once (review 03.12., finding 34). */}
                {visitsLabel ? (
                  <VisitsLine
                    label={visitsLabel}
                    onPress={jumpToHistory}
                    testID="activity-visits"
                  />
                ) : null}
                <RatingWithComments
                  item={activity}
                  kind="activity"
                  onComments={jumpToComments}
                  onRatings={jumpToHistory}
                  testID="activity-average"
                />
                {/* "Du" with the own half stars, the others only to look at, as on a recipe and a
              restaurant (spec 0031, AC-086). */}
                <MemberRatings
                  ratings={activity.ratings}
                  members={members}
                  me={me.id}
                  onRate={(stars) => rateActivity(activity.id, stars)}
                  disabled={online.disabled}
                  hint={online.hint}
                  testID="activity-stars"
                />
                {online.hint ? (
                  <Text variant="small" color="warn" testID="activity-offline-hint">
                    {online.hint}
                  </Text>
                ) : null}
                <Row gap={10} wrap style={{ marginTop: 4 }}>
                  {/* Only with a map link (spec 0036, AC-018; before AC-015: with a place). */}
                  {showsRoute(activity) ? (
                    <Button
                      label="Route"
                      icon="map-pin"
                      onPress={() => setRouteOpen(true)}
                      testID="activity-route"
                    />
                  ) : null}
                  {website ? (
                    <Button
                      label="Webseite"
                      icon="external-link"
                      variant="secondary"
                      onPress={() => openLink(website)}
                      testID="activity-website-open"
                    />
                  ) : null}
                  <Button
                    label="Einplanen"
                    icon="calendar-plus"
                    variant="secondary"
                    disabled={online.disabled || !hasSlot}
                    hint={online.hint}
                    onPress={() => props.onWindow('einplanen')}
                    testID="activity-plan"
                  />
                </Row>
              </Stack>
            </>
          }
          side={
            <>
              {/* Spec 0136, REQ-009: the trainings at its entries, only with a Sportart. */}
              <HomeActivityTrainings activity={activity} />

              <VisitList
                ref={historySection}
                kind="activity"
                itemId={activity.id}
                title="Besuche"
                empty="Noch nicht gemacht. Vergangene Tage aus dem Plan stehen dann hier."
                testID="activity-history"
              />

              <ItemComments
                ref={commentsSection}
                kind="activity"
                itemId={activity.id}
                testID="activity-comments"
              />
            </>
          }
        />

        <RouteSheet restaurant={activity} visible={routeOpen} onClose={() => setRouteOpen(false)} />
        {props.window === 'bearbeiten' ? (
          <ActivityFormSheet
            activity={activity}
            onClose={() => props.onWindow(undefined)}
            onOpenExisting={props.onOpen}
          />
        ) : null}
        {props.window === 'einplanen' && hasSlot ? (
          <PlanPlaceSheet
            kind="activity"
            place={activity}
            onClose={() => props.onWindow(undefined)}
          />
        ) : null}
      </View>
    </DetailPage>
  );
}
