import {
  createActivity,
  createRestaurant,
  savePhotoFromAddress,
  useActivities,
  useActivityKinds,
  useCurrentMember,
  useRestaurants,
} from '@housekeeping/api';
import {
  activityDraftOfCard,
  restaurantDraftOfCard,
  savedPlaceOf,
  type AgentCard,
  type Id,
} from '@housekeeping/core';
import {
  Badge,
  Button,
  Icon,
  IconButton,
  Menu,
  Photo,
  Row,
  Text,
  toast,
  useTheme,
} from '@housekeeping/ui';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { PlanPlaceSheet } from '@/features/meal-plan/plan-place-sheet';
import { errorMessage } from '@/features/shell/error-message';
import { createUnlessKnown } from '@/features/shell/known-entries';
import { useOnlineOnly } from '@/features/shell/offline';
import { openLink } from '@/lib/open-link';

import { EntryMenu, type HouseholdEntry } from './agent-entry-menu';
import { EntryToggles, ROW_PHOTO } from './agent-entry-row';
import { useAgentOpen } from './agent-open-context';

// Spec 0066, REQ-006/REQ-007: one place the agent found in the web — the Google photo (never
// stored), name, stars · price · kind, the open status, why it fits, "Speichern" through the app's
// own write path. Spec 0069, REQ-014 and REQ-024: website and Google Maps when known, "Speichern und
// einplanen"; once saved it is a household entry with everything that can do.

/** The card's Google photo as it was loaded for this chat (agent-place-cards.tsx). */
export interface CardPhoto {
  uri?: string;
  loading: boolean;
}

/** "4,5 · €€€ · Gourmet" (the stars only from Google, decision 6). */
function metaLine(card: AgentCard): string {
  const price = card.priceLevel ? '€'.repeat(card.priceLevel) : card.priceRange;
  return [
    card.rating !== undefined
      ? card.rating.toLocaleString('de-DE', { maximumFractionDigits: 1 })
      : '',
    price ?? '',
    card.category ?? '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The entry this card was saved as, with the household's own data. */
function useSavedEntry(card: AgentCard): HouseholdEntry | undefined {
  const restaurants = useRestaurants();
  const activities = useActivities();
  const saved = savedPlaceOf(card, restaurants, activities);
  if (saved?.kind === 'restaurant') {
    const entry = restaurants.find((row) => row.id === saved.id);
    return entry && { kind: 'restaurant', entry };
  }
  const entry = saved && activities.find((row) => row.id === saved.id);
  return entry && { kind: 'activity', entry };
}

/** "Speichern": asks "Gibt es das schon?" first (spec 0076, REQ-008); the photo follows. */
function useSavePlace(card: AgentCard): (onSaved?: (id: Id) => void) => void {
  const kinds = useActivityKinds();
  const openEntry = useAgentOpen();
  const save = (onSaved?: (id: Id) => void) => {
    let id: string;
    try {
      id =
        card.kind === 'restaurant'
          ? createRestaurant(restaurantDraftOfCard(card))
          : createActivity(activityDraftOfCard(card, kinds));
    } catch (error) {
      toast.show({ message: errorMessage(error) });
      return;
    }
    onSaved?.(id);
    const imageUrl = card.imageUrl;
    if (!imageUrl) {
      toast.show({ message: `${card.name} ist gespeichert`, duration: 2500 });
      return;
    }
    // Preview 28.11.: through the usual photo path; without it the notice says so calmly.
    void savePhotoFromAddress({ kind: card.kind, id }, imageUrl).then((withPhoto) =>
      toast.show({
        message: withPhoto
          ? `${card.name} ist gespeichert, mit Foto`
          : `${card.name} ist gespeichert – das Foto ließ sich nicht übernehmen`,
        duration: 3000,
      }),
    );
  };
  return (onSaved) =>
    createUnlessKnown({
      kind: card.kind,
      name: card.name,
      websiteUrl: card.websiteUrl,
      onCreate: () => save(onSaved),
      onOpen: (id) => openEntry({ kind: card.kind, id }),
    });
}

/** The quiet buttons of a card and ⋯: 44 pt to tap. */
const ICON = 44;

/** The card's one button with a word, then the quiet ones: Google Maps, website, ⋯. */
function PlaceActions(props: {
  card: AgentCard;
  saved: HouseholdEntry | undefined;
  inRow?: boolean;
  /** Heart and "Auswahl" of a saved place, after the gap: nothing before them moves. */
  toggles?: ReactNode;
  testID: string;
}) {
  const { card, saved, testID } = props;
  const { mapsUrl, websiteUrl } = card;
  const online = useOnlineOnly();
  const openEntry = useAgentOpen();
  const save = useSavePlace(card);
  const [planning, setPlanning] = useState<Id | undefined>();
  // Review 03.12.: "Öffnen" keeps the room of "Speichern", so the buttons beside it stay put.
  const [slot, setSlot] = useState(0);
  // Spec 0075, AC-088: where the row has no room for all of them (a saved place with heart and
  // "Auswahl" on a phone), the website goes into ⋯; it stays a button wherever it fits.
  const [room, setRoom] = useState(0);
  const [togglesWidth, setTogglesWidth] = useState(0);
  const icons = [mapsUrl, websiteUrl, 'more'].filter(Boolean).length;
  const folded =
    websiteUrl !== undefined && room > 0 && slot + togglesWidth + icons * ICON > room + 0.5;
  const website = folded ? undefined : websiteUrl;
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center' }}
      onLayout={(event) => setRoom(event.nativeEvent.layout.width)}
    >
      <View
        style={{ minWidth: slot, alignItems: 'flex-start' }}
        onLayout={(event) => {
          const width = event.nativeEvent.layout.width;
          setSlot((current) => Math.max(current, width));
        }}
      >
        {saved ? (
          <Button
            label="Öffnen"
            variant="secondary"
            size="sm"
            onPress={() => openEntry({ kind: card.kind, id: saved.entry.id })}
            accessibilityLabel={`${card.name} öffnen`}
            testID={`${testID}-saved`}
          />
        ) : (
          <Button
            label="Speichern"
            variant="secondary"
            size="sm"
            disabled={online.disabled}
            hint={online.hint}
            onPress={() => save()}
            accessibilityLabel={`${card.name} als ${card.kind === 'restaurant' ? 'Restaurant' : 'Aktivität'} speichern`}
            testID={`${testID}-save`}
          />
        )}
      </View>
      <View style={{ flex: 1 }} />
      {props.toggles ? (
        <View
          style={{ flexDirection: 'row', alignItems: 'center' }}
          onLayout={(event) => setTogglesWidth(event.nativeEvent.layout.width)}
        >
          {props.toggles}
        </View>
      ) : null}
      {mapsUrl ? (
        <IconButton
          icon="map-pin"
          size={ICON}
          label={`${card.name} in Google Maps`}
          onPress={() => openLink(mapsUrl)}
          testID={`${testID}-maps`}
        />
      ) : null}
      {website ? (
        <IconButton
          icon="external-link"
          size={ICON}
          label={`Webseite von ${card.name}`}
          onPress={() => openLink(website)}
          testID={`${testID}-website`}
        />
      ) : null}
      {saved ? (
        <EntryMenu
          item={saved}
          websiteShown={website !== undefined}
          website={folded ? websiteUrl : undefined}
          mapsShown={mapsUrl !== undefined}
          inRow={props.inRow}
          testID={`${testID}-more`}
        />
      ) : (
        // Review 03.12.: no "Route" here, the map button beside it already leads there.
        <Menu<'plan' | 'website'>
          trigger="icon"
          icon="ellipsis"
          iconSize={ICON}
          label="Mehr"
          accessibilityLabel={`Mehr zu ${card.name}`}
          options={[
            {
              value: 'plan',
              label: 'Speichern und einplanen',
              disabled: online.disabled,
              hint: online.hint,
            },
            ...(folded ? [{ value: 'website' as const, label: 'Webseite' }] : []),
          ]}
          onChange={(action) => {
            if (action === 'website' && websiteUrl) openLink(websiteUrl);
            else save(setPlanning);
          }}
          testID={`${testID}-more`}
        />
      )}
      {planning ? (
        <PlanPlaceSheet
          kind={card.kind}
          place={{ id: planning, name: card.name }}
          onClose={() => setPlanning(undefined)}
        />
      ) : null}
    </View>
  );
}

/** "★ 4,5 · €€€ · Gourmet", in a row followed by the open status. */
function PlaceMeta(props: { card: AgentCard; testID: string; openStatus?: boolean }) {
  const { card } = props;
  const meta = metaLine(card);
  const status = props.openStatus ? card.openStatus : undefined;
  if (!meta && !status) return null;
  return (
    <Row gap={8}>
      {meta ? (
        <Row gap={4} style={{ flexShrink: 1 }}>
          {card.rating !== undefined ? <Icon name="star" size={14} color="star" filled /> : null}
          <Text
            variant="small"
            color="muted"
            numberOfLines={1}
            style={{ flexShrink: 1 }}
            testID={`${props.testID}-meta`}
          >
            {meta}
          </Text>
        </Row>
      ) : null}
      {status ? (
        <Text variant="small" color="accent" numberOfLines={1} style={{ flexShrink: 1 }}>
          {status}
        </Text>
      ) : null}
    </Row>
  );
}

function PlacePhoto(props: {
  card: AgentCard;
  photo: CardPhoto;
  size: { width: number; height: number; radius: number } | { aspectRatio: number; radius: number };
  testID: string;
}) {
  const { card, photo } = props;
  return (
    <Photo
      {...props.size}
      source={photo.uri ? { uri: photo.uri } : undefined}
      loading={photo.loading}
      placeholderIcon={card.kind === 'restaurant' ? 'utensils' : 'mountain'}
      alt={photo.uri ? `Foto von ${card.name} aus Google Maps` : undefined}
      testID={`${props.testID}-photo`}
    />
  );
}

export function PlaceCard(props: { card: AgentCard; photo: CardPhoto; testID: string }) {
  const { card, testID } = props;
  const theme = useTheme();
  const me = useCurrentMember();
  const saved = useSavedEntry(card);
  return (
    <View
      testID={testID}
      style={{
        flex: 1,
        borderRadius: theme.shape.radius.card,
        backgroundColor: theme.colors.surface,
        borderWidth: theme.shape.cardBorder ? 1 : 0,
        borderColor: theme.colors.border,
        overflow: 'hidden',
      }}
    >
      <PlacePhoto {...props} size={{ aspectRatio: 16 / 9, radius: 0 }} />
      {saved ? (
        <View style={{ position: 'absolute', top: 4, right: 4 }}>
          <EntryToggles item={saved} isFavorite={saved.entry.favoriteOf.includes(me.id)} overlay />
        </View>
      ) : null}
      <View style={{ padding: 12, paddingBottom: 6, gap: 4, flexGrow: 1 }}>
        {card.step ? <Badge label={card.step} tone="accent" /> : null}
        <Text variant="cardTitle" numberOfLines={2} testID={`${testID}-name`}>
          {card.name}
        </Text>
        <PlaceMeta card={card} testID={testID} />
        {card.openStatus ? (
          <Text variant="small" color="accent" numberOfLines={1}>
            {card.openStatus}
          </Text>
        ) : null}
        {card.why ? (
          <Text variant="small" numberOfLines={3}>
            {card.why}
          </Text>
        ) : null}
        <View style={{ paddingTop: 4, marginTop: 'auto', marginRight: -8 }}>
          <PlaceActions card={card} saved={saved} testID={testID} />
        </View>
      </View>
    </View>
  );
}

/**
 * The same place as a row of the list; `narrow`: the buttons stand under the text. Review 03.12.:
 * saving changes nothing in the line of the text: the heart has its room beside it already, on a
 * phone it joins the buttons below; there the open status has a line of its own.
 */
export function PlaceRow(props: {
  card: AgentCard;
  photo: CardPhoto;
  narrow: boolean;
  testID: string;
}) {
  const { card, narrow, testID } = props;
  const theme = useTheme();
  const me = useCurrentMember();
  const saved = useSavedEntry(card);
  const toggles = saved ? (
    <EntryToggles item={saved} isFavorite={saved.entry.favoriteOf.includes(me.id)} inRow />
  ) : null;
  const actions = (
    <PlaceActions
      card={card}
      saved={saved}
      inRow
      toggles={narrow ? toggles : undefined}
      testID={testID}
    />
  );
  return (
    <View testID={testID} style={{ padding: 8, paddingRight: 4, gap: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <PlacePhoto
          {...props}
          size={{ width: ROW_PHOTO, height: ROW_PHOTO, radius: theme.shape.radius.photo }}
        />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Row gap={8} align="flex-start">
            <Text
              variant="rowTitle"
              numberOfLines={2}
              style={{ flexShrink: 1 }}
              testID={`${testID}-name`}
            >
              {card.name}
            </Text>
            {card.step ? <Badge label={card.step} tone="accent" /> : null}
          </Row>
          <PlaceMeta card={card} testID={testID} openStatus={!narrow} />
          {narrow && card.openStatus ? (
            <Text variant="small" color="accent" numberOfLines={1} testID={`${testID}-open`}>
              {card.openStatus}
            </Text>
          ) : null}
          {card.why ? (
            <Text variant="small" numberOfLines={2}>
              {card.why}
            </Text>
          ) : null}
        </View>
        {narrow ? null : (
          <View style={{ minWidth: 44, alignItems: 'flex-end' }} testID={`${testID}-toggles`}>
            {toggles}
          </View>
        )}
        {narrow ? null : actions}
      </View>
      {narrow ? <View style={{ paddingLeft: ROW_PHOTO + 12 }}>{actions}</View> : null}
    </View>
  );
}
