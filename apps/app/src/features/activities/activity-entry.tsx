import { toggleActivityFavorite, useActivityKindsById } from '@housekeeping/api';
import type { Activity, Visits } from '@housekeeping/core';
import { Row, Text } from '@housekeeping/ui';
import { View } from 'react-native';

import { CornerToggle } from '@/features/shell/corner-toggle';
import { AverageRating } from '@/features/shell/household-rating';
import {
  ListEntry,
  PlaceTile,
  useRowPhoto,
  useRowTitleLines,
  type BesideProps,
} from '@/features/shell/list-view';
import { useOnlineOnly } from '@/features/shell/offline';
import { SelectionToggle } from '@/features/shell/selection-toggle';

import { ActivityPhoto, useActivityIcon } from './activity-photo';
import { activityPlaceLine, activityVisitsLabel } from './labels';
import { toggleRemembered } from './remember';

// One activity of a list, as a row or a tile: in "Erleben" and in the agent's chat (spec 0069,
// REQ-024).

/**
 * Heart (my favourite) and bookmark (remembered by the household) at the top right of every row
 * and tile; a tap toggles without opening the activity (spec 0041, AC-017).
 */
export function ActivityToggles(props: {
  activity: Activity;
  isFavorite: boolean;
  overlay?: boolean;
  /** Where a row has the bookmark in its ⋯ (spec 0069, REQ-024). */
  withoutRemember?: boolean;
}) {
  const online = useOnlineOnly();
  const { activity } = props;
  return (
    <Row gap={0}>
      <CornerToggle
        icon="heart"
        label={props.isFavorite ? 'Favorit' : 'Als Favorit markieren'}
        active={props.isFavorite}
        disabled={online.disabled}
        hint={online.hint}
        overlay={props.overlay}
        onPress={() => toggleActivityFavorite(activity.id)}
        testID={`activity-${activity.id}-favorite`}
      />
      {props.withoutRemember ? null : (
        <CornerToggle
          icon="bookmark"
          label={activity.remembered ? 'Gemerkt' : 'Merken'}
          active={activity.remembered}
          disabled={online.disabled}
          hint={online.hint}
          overlay={props.overlay}
          onPress={() => toggleRemembered(activity)}
          testID={`activity-${activity.id}-remember`}
        />
      )}
      <SelectionToggle
        kind="activity"
        itemId={activity.id}
        name={activity.name}
        overlay={props.overlay}
        testID={`activity-${activity.id}-selection`}
      />
    </Row>
  );
}

/**
 * "Kacheln" (spec 0038, AC-006): the own photo big in 4:3, else the symbol of its kind or its own
 * symbol (spec 0041, AC-005); kind, place, favourite, rating and visits below the name.
 */
export function ActivityTile(
  props: BesideProps & {
    activity: Activity;
    average?: number;
    isFavorite: boolean;
    visits?: Visits;
    onPress: () => void;
  },
) {
  const kindsById = useActivityKindsById();
  const { activity } = props;
  const id = activity.id;
  const icon = useActivityIcon(activity);
  const kind = activity.kindId === undefined ? undefined : kindsById[activity.kindId];
  const placeLine = [kind?.name, activityPlaceLine(activity)].filter(Boolean).join(' · ');
  const last = props.visits ? activityVisitsLabel(props.visits) : undefined;
  const signals = props.average !== undefined || last !== undefined;
  return (
    <PlaceTile
      testID={`activity-${id}`}
      name={activity.name}
      photoPath={activity.photoPath}
      placeholderIcon={icon}
      meta={
        <View style={{ gap: 4 }}>
          {placeLine ? (
            <Text variant="caption" color="muted" numberOfLines={1} testID={`activity-${id}-place`}>
              {placeLine}
            </Text>
          ) : null}
          {signals ? (
            <Row gap={8} wrap>
              <AverageRating average={props.average} testID={`activity-${id}-stars`} />
              {last ? (
                <Text variant="caption" color="muted" testID={`activity-${id}-last`}>
                  {last}
                </Text>
              ) : null}
            </Row>
          ) : null}
        </View>
      }
      corner={<ActivityToggles activity={activity} isFavorite={props.isFavorite} overlay />}
      selected={props.selected}
      onOpenBeside={props.onOpenBeside}
      action={props.action}
      onPress={props.onPress}
      href={`/aktivitaet/${id}`}
    />
  );
}

export function ActivityCard(props: {
  activity: Activity;
  average?: number;
  isFavorite: boolean;
  visits?: Visits;
  selected?: boolean;
  onPress: () => void;
}) {
  const photo = useRowPhoto(56);
  const titleLines = useRowTitleLines();
  const kindsById = useActivityKindsById();
  const { activity } = props;
  const id = activity.id;
  const kind = activity.kindId === undefined ? undefined : kindsById[activity.kindId];
  const placeLine = [kind?.name, activityPlaceLine(activity)].filter(Boolean).join(' · ');
  const last = props.visits ? activityVisitsLabel(props.visits) : undefined;
  return (
    // The toggles stand beside the card's button, not inside it (button in button).
    <View style={{ flexGrow: 1 }}>
      <ListEntry
        testID={`activity-${id}`}
        label={activity.name}
        href={`/aktivitaet/${id}`}
        selected={!!props.selected}
        onPress={props.onPress}
      >
        <ActivityPhoto
          activity={activity}
          size="thumb"
          width={photo}
          height={photo}
          testID={`activity-${id}`}
        />
        <View style={{ flex: 1, minWidth: 0, gap: 2, paddingRight: 76 }}>
          <Row gap={6}>
            <Text variant="rowTitle" numberOfLines={titleLines} style={{ flexShrink: 1 }}>
              {activity.name}
            </Text>
          </Row>
          {placeLine ? (
            <Text variant="small" color="muted" numberOfLines={1} testID={`activity-${id}-place`}>
              {placeLine}
            </Text>
          ) : null}
          <Row gap={8} wrap>
            <AverageRating average={props.average} testID={`activity-${id}-stars`} />
            {last ? (
              <Text variant="caption" color="muted" testID={`activity-${id}-last`}>
                {last}
              </Text>
            ) : null}
          </Row>
        </View>
      </ListEntry>
      <View style={{ position: 'absolute', top: 4, right: 4 }}>
        <ActivityToggles activity={activity} isFavorite={props.isFavorite} />
      </View>
    </View>
  );
}
