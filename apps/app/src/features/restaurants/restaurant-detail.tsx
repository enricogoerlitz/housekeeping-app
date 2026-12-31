import {
  rateRestaurant,
  removeRestaurantPhoto,
  setRestaurantPhoto,
  toggleRestaurantFavorite,
  useCurrentMember,
  useMembers,
  useRestaurant,
  useToday,
} from '@housekeeping/api';
import {
  showsRoute,
  isWebUrl,
  priceLabel,
  restaurantImageContext,
  visitsOf,
  type Id,
  type Restaurant,
  placeShareText,
} from '@housekeeping/core';
import {
  Badge,
  Button,
  EmptyState,
  Icon,
  IconButton,
  Menu,
  Row,
  Section,
  Stack,
  Text,
  openKeyboardNow,
  stickyTopStyle,
  useListDetailClose,
  useTheme,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, View } from 'react-native';

import { usePlanHistory } from '@/features/meal-plan/series-entries';
import { PlanPlaceSheet } from '@/features/meal-plan/plan-place-sheet';
import { useClosedByWindow } from '@/features/shell/closed-by-window';
import { DetailPage, DetailTitle } from '@/features/shell/detail-page';
import { FavoriteButton } from '@/features/shell/favorite-button';
import { MemberRatings } from '@/features/shell/member-ratings';
import { useOnlineOnly } from '@/features/shell/offline';
import { SelectionToggle, useSelectionMenuOption } from '@/features/shell/selection-toggle';
import { DETAIL_COLUMN, DetailPhotoBlock } from '@/features/shell/own-photo';
import { useDeletePlace } from '@/features/shell/use-delete-place';
import { VisitList, VisitsLine, useVisitsJump, type SectionRef } from '@/features/shell/visits';
import {
  ItemComments,
  RatingWithComments,
  useCommentLostWhenGone,
} from '@/features/comments/item-comments';
import { openLink } from '@/lib/open-link';
import { shareTarget, shareText } from '@/lib/share';
import { DetailColumns } from '@/features/shell/detail-columns';

import { EditRestaurantSheet } from './add-restaurant-sheet';
import { visitsLabel } from './labels';
import { RESTAURANT_ICON, type RestaurantFormFocus } from './restaurant-form';
import { RouteSheet } from './route-sheet';

/** The windows of a restaurant's detail; they stand in the address (spec 0019, REQ-013). */
export type RestaurantWindow = 'bearbeiten' | 'einplanen';

export interface RestaurantDetailProps {
  restaurantId: Id;
  /** Shows a back arrow (own page). */
  onBack?: () => void;
  /** The origin on the back link (spec 0019, REQ-006). */
  backLabel?: string;
  /** Shows a close button (split view on wide screens). */
  onClose?: () => void;
  /** The open window and how to open or close one (address of the page showing the detail). */
  window?: RestaurantWindow;
  onWindow: (window: RestaurantWindow | undefined) => void;
  /** After "Löschen": the grid or the list (spec 0024, REQ-010). */
  onDeleted: () => void;
  /** Opens another restaurant (a duplicate link in "Restaurant bearbeiten"). */
  onOpen: (restaurantId: Id) => void;
}

/**
 * One restaurant: photo, rating and favourite per person, the shared note to read, its visits,
 * "Route", "Webseite", "Einplanen", "Bearbeiten" and ⋯ "Löschen" (spec 0002, AC-010, AC-013;
 * spec 0024).
 */
export function RestaurantDetail(props: RestaurantDetailProps) {
  const restaurant = useRestaurant(props.restaurantId);
  const router = useRouter();
  // Spec 0220 (Z15-02): a comment typed under it is named as it goes.
  useCommentLostWhenGone('restaurant', restaurant?.id, restaurant?.name);
  if (!restaurant) {
    return (
      <DetailPage
        onBack={props.onBack}
        backLabel={props.backLabel}
        title="Restaurant"
        tone="essen"
        testID="restaurant-screen"
      >
        <EmptyState
          icon="utensils"
          title="Restaurant nicht gefunden"
          text="Vielleicht gehört es zu einem anderen Haushalt."
          testID="restaurant-not-found"
        >
          <Button
            label="Zu den Restaurants"
            icon="arrow-left"
            // AC-029: next to the list back to the grid, keeping search and filter.
            onPress={
              props.onClose ??
              (() => router.replace({ pathname: '/erleben', params: { ansicht: 'restaurants' } }))
            }
            testID="restaurant-not-found-back"
          />
        </EmptyState>
      </DetailPage>
    );
  }
  return <RestaurantDetailBody key={restaurant.id} restaurant={restaurant} {...props} />;
}

function RestaurantDetailBody(props: RestaurantDetailProps & { restaurant: Restaurant }) {
  const theme = useTheme();
  const closedByWindow = useClosedByWindow();
  const closeRef = useListDetailClose();
  const { restaurant } = props;
  const online = useOnlineOnly();
  const me = useCurrentMember();
  const members = useMembers();
  const entries = usePlanHistory();
  const today = useToday();
  const [routeOpen, setRouteOpen] = useState(false);
  // Where "Restaurant bearbeiten" puts the cursor: "Notiz hinzufügen" opens it in "Notiz".
  const [focus, setFocus] = useState<RestaurantFormFocus | undefined>();
  const visitsSection: SectionRef = useRef(null);
  const jumpToVisits = useVisitsJump(visitsSection);
  const commentsSection: SectionRef = useRef(null);
  const jumpToComments = useVisitsJump(commentsSection);
  const remove = useDeletePlace('restaurant', restaurant, props.onDeleted);
  const selection = useSelectionMenuOption('restaurant', restaurant.id);

  const visits = visitsOf('restaurant', restaurant.id, entries, today);
  const isFavorite = restaurant.favoriteOf.includes(me.id);
  const meta = [restaurant.cuisine, priceLabel(restaurant.priceLevel)].filter(Boolean).join(' · ');
  const website =
    restaurant.websiteUrl && isWebUrl(restaurant.websiteUrl) ? restaurant.websiteUrl : undefined;
  // The pencil opens the form calm, without a cursor: the keyboard coming up while the window slid
  // in made it judder (Nachklick 27.11., Ruckeln). An action aimed at a field ("Notiz
  // hinzufügen") puts the cursor there, with the keyboard on the iPhone (spec 0033, REQ-006).
  const edit = (at?: RestaurantFormFocus) => {
    // Name and note correct as you type, the link does not: the keyboard comes as the field has it,
    // or it grows by its suggestion bar once the field takes over (spec 0199, F10-10).
    if (at) openKeyboardNow(at === 'link' ? undefined : { autoCorrect: true });
    setFocus(at);
    props.onWindow('bearbeiten');
  };

  const favorite = (
    <FavoriteButton
      testID="restaurant-favorite"
      active={isFavorite}
      disabled={online.disabled}
      hint={online.hint}
      onPress={() => toggleRestaurantFavorite(restaurant.id)}
    />
  );
  // "Teilen" (spec 0047, REQ-001): only the link to the page; works offline.
  const share = () => void shareTarget({ kind: 'restaurant', id: restaurant.id });
  // Spec 0037 and review 0003 (B-06): editing is the pencil at the top right, as on a recipe.
  const editButton = (
    <IconButton
      icon="pencil"
      size={44}
      label="Bearbeiten"
      disabled={online.disabled}
      hint={online.hint}
      onPress={() => edit()}
      testID="restaurant-edit"
    />
  );
  // "Teilen" stands at the photo, so ⋯ holds "Löschen" (spec 0054, REQ-003) and, outside the
  // "Auswahlmodus", "Zur Auswahl hinzufügen" (spec 0070, AC-042).
  const more = (
    <Menu<'selection' | 'friends' | 'delete'>
      trigger="icon"
      icon="ellipsis"
      label="Mehr"
      accessibilityLabel={`Mehr zu ${restaurant.name}`}
      options={[
        ...(selection.option ? [selection.option] : []),
        { value: 'friends', label: 'Mit Freunden teilen' },
        { value: 'delete', label: 'Löschen', disabled: online.disabled, hint: online.hint },
      ]}
      onChange={(action) => {
        if (action === 'selection') selection.run();
        else if (action === 'friends') void shareText(placeShareText(restaurant));
        else remove();
      }}
      testID="restaurant-more"
    />
  );

  return (
    <DetailPage
      onBack={props.onBack}
      backLabel={props.backLabel}
      title={restaurant.name}
      titleTestID="restaurant-title"
      right={
        <Row gap={4}>
          {favorite}
          {editButton}
          {more}
        </Row>
      }
      tone="essen"
      testID="restaurant-screen"
    >
      <View testID="restaurant-detail">
        {props.onBack ? null : (
          <Row
            justify="space-between"
            style={{ marginBottom: 8, ...stickyTopStyle(Platform.OS, theme.colors.bg) }}
          >
            {props.onClose && !closedByWindow ? (
              <IconButton
                ref={closeRef}
                icon="x"
                label="Restaurant schließen"
                onPress={props.onClose}
                testID="restaurant-close"
              />
            ) : (
              <View />
            )}
            <Row gap={4}>
              {favorite}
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
                photoPath={restaurant.photoPath}
                name={restaurant.name}
                aiContext={restaurantImageContext(restaurant)}
                placeholderIcon={RESTAURANT_ICON}
                onChange={(photo) => setRestaurantPhoto(restaurant.id, photo)}
                onRemove={() => removeRestaurantPhoto(restaurant.id)}
                onShare={share}
                corner={
                  <SelectionToggle
                    kind="restaurant"
                    itemId={restaurant.id}
                    name={restaurant.name}
                    overlay
                    testID="restaurant-selection"
                  />
                }
                testPrefix="restaurant"
              />

              <Stack gap={10} style={{ marginTop: 16, marginBottom: 24 }}>
                <DetailTitle testID="restaurant-title">{restaurant.name}</DetailTitle>
                {meta ? (
                  <Text color="muted" testID="restaurant-meta">
                    {meta}
                  </Text>
                ) : null}
                {restaurant.address ? (
                  <Row gap={6} align="flex-start">
                    <Icon name="map-pin" size={16} color="muted" />
                    <Text
                      variant="small"
                      color="muted"
                      selectable
                      style={{ flexShrink: 1 }}
                      testID="restaurant-address-text"
                    >
                      {restaurant.address}
                    </Text>
                  </Row>
                ) : null}
                {/* Without a visit "Besuche" below says so, once (review 03.12., finding 34). */}
                {visits.count > 0 ? (
                  <VisitsLine
                    label={visitsLabel(visits)}
                    onPress={jumpToVisits}
                    testID="restaurant-visits"
                  />
                ) : null}
                {restaurant.tags.length > 0 ? (
                  <View testID="restaurant-tags-shown">
                    <Row gap={6} wrap>
                      {restaurant.tags.map((tag) => (
                        <Badge key={tag} label={tag} />
                      ))}
                    </Row>
                  </View>
                ) : null}
                <RatingWithComments
                  item={restaurant}
                  kind="restaurant"
                  onComments={jumpToComments}
                  onRatings={jumpToVisits}
                  testID="restaurant-average"
                />
                {/* "Du" with the own half stars, the others only to look at (spec 0008, E15, AC-041). */}
                <MemberRatings
                  ratings={restaurant.ratings}
                  members={members}
                  me={me.id}
                  onRate={(stars) => rateRestaurant(restaurant.id, stars)}
                  disabled={online.disabled}
                  hint={online.hint}
                  testID="restaurant-stars"
                />
                {online.hint ? (
                  <Text variant="small" color="warn" testID="restaurant-offline-hint">
                    {online.hint}
                  </Text>
                ) : null}
                <Row gap={10} wrap style={{ marginTop: 4 }}>
                  {/* Only with a map link (spec 0036, AC-018). */}
                  {showsRoute(restaurant) ? (
                    <Button
                      label="Route"
                      icon="map-pin"
                      onPress={() => setRouteOpen(true)}
                      testID="restaurant-route"
                    />
                  ) : null}
                  {website ? (
                    <Button
                      label="Webseite"
                      icon="external-link"
                      variant="secondary"
                      onPress={() => openLink(website)}
                      testID="restaurant-website-open"
                    />
                  ) : null}
                  <Button
                    label="Einplanen"
                    icon="calendar-plus"
                    variant="secondary"
                    disabled={online.disabled}
                    hint={online.hint}
                    onPress={() => props.onWindow('einplanen')}
                    testID="restaurant-plan"
                  />
                </Row>
              </Stack>
            </>
          }
          side={
            <>
              <View style={{ maxWidth: DETAIL_COLUMN }}>
                <Section
                  title="Notiz"
                  testID="restaurant-notes-section"
                  // An existing note is edited with the pencil at the top; an empty one keeps its first
                  // step (spec 0054, REQ-005).
                  action={
                    restaurant.notes ? undefined : (
                      <Button
                        label="Notiz hinzufügen"
                        icon="pencil"
                        variant="link"
                        size="sm"
                        disabled={online.disabled}
                        hint={online.hint}
                        onPress={() => edit('notes')}
                        testID="restaurant-notes-edit"
                      />
                    )
                  }
                >
                  <Text
                    selectable
                    color={restaurant.notes ? 'text' : 'muted'}
                    testID="restaurant-notes-text"
                  >
                    {restaurant.notes ?? 'Noch keine Notiz'}
                  </Text>
                </Section>
              </View>

              <VisitList
                ref={visitsSection}
                kind="restaurant"
                itemId={restaurant.id}
                title="Besuche"
                empty="Noch kein Besuch. Vergangene Tage aus dem Kalender stehen dann hier."
                testID="restaurant-history"
              />

              <View style={{ maxWidth: DETAIL_COLUMN }}>
                <ItemComments
                  ref={commentsSection}
                  kind="restaurant"
                  itemId={restaurant.id}
                  testID="restaurant-comments"
                />
              </View>
            </>
          }
        />

        <RouteSheet
          restaurant={restaurant}
          visible={routeOpen}
          onClose={() => setRouteOpen(false)}
        />
        {props.window === 'bearbeiten' ? (
          <EditRestaurantSheet
            restaurant={restaurant}
            focus={focus}
            onClose={() => props.onWindow(undefined)}
            onOpenExisting={props.onOpen}
          />
        ) : null}
        {props.window === 'einplanen' ? (
          <PlanPlaceSheet
            kind="restaurant"
            place={restaurant}
            onClose={() => props.onWindow(undefined)}
          />
        ) : null}
      </View>
    </DetailPage>
  );
}
