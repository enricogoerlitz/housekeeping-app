import { useHousehold } from '@housekeeping/api';
import {
  isWebUrl,
  showsRoute,
  type Activity,
  type Recipe,
  type Restaurant,
} from '@housekeeping/core';
import { Menu, type MenuOption } from '@housekeeping/ui';
import { useState } from 'react';

import { toggleRemembered } from '@/features/activities/remember';
import { PlanPlaceSheet } from '@/features/meal-plan/plan-place-sheet';
import { PlanRecipeSheet } from '@/features/meal-plan/plan-recipe-sheet';
import { RouteSheet } from '@/features/restaurants/route-sheet';
import { useOnlineOnly } from '@/features/shell/offline';
import { useSelectionMenuOption } from '@/features/shell/selection-toggle';
import { openLink } from '@/lib/open-link';
import { shareTarget } from '@/lib/share';

// Spec 0069, REQ-024 (AC-071): ⋯ of a household entry in the chat — what its page offers, through
// the same windows and commands. Heart, bookmark and "Auswahl" stand on the card, as in the lists.

/** One of the household's entries the agent shows; a collection is a recipe here. */
export type HouseholdEntry =
  | { kind: 'recipe'; entry: Recipe }
  | { kind: 'restaurant'; entry: Restaurant }
  | { kind: 'activity'; entry: Activity };

export const entryName = (item: HouseholdEntry): string =>
  item.kind === 'recipe' ? item.entry.title : item.entry.name;

type Action = 'plan' | 'route' | 'website' | 'remember' | 'share' | 'selection';

export function EntryMenu(props: {
  item: HouseholdEntry;
  /** The card has the website as a button of its own. */
  websiteShown?: boolean;
  /** The website the card knows, which ⋯ offers when its button found no room (spec 0075, AC-088). */
  website?: string;
  /** The card has Google Maps as a button of its own: no "Route" beside it (review 03.12.). */
  mapsShown?: boolean;
  /** A row of the list: the bookmark of an activity stands here. */
  inRow?: boolean;
  testID: string;
}) {
  const { item } = props;
  const online = useOnlineOnly();
  const hasSlot = useHousehold().mealSlots.length > 0;
  const selection = useSelectionMenuOption(item.kind, item.entry.id);
  const [window, setWindow] = useState<'plan' | 'route' | undefined>();
  const close = () => setWindow(undefined);
  const place = item.kind === 'recipe' ? undefined : item.entry;
  const website =
    props.website ??
    (place?.websiteUrl && isWebUrl(place.websiteUrl) ? place.websiteUrl : undefined);
  const options: MenuOption<Action>[] = [
    {
      value: 'plan',
      label: 'Einplanen',
      disabled: online.disabled || (item.kind === 'activity' && !hasSlot),
      hint: online.hint,
    },
  ];
  if (place && showsRoute(place) && !props.mapsShown)
    options.push({ value: 'route', label: 'Route' });
  if (website && !props.websiteShown) options.push({ value: 'website', label: 'Webseite' });
  if (props.inRow && item.kind === 'activity')
    options.push({
      value: 'remember',
      label: item.entry.remembered ? 'Nicht mehr merken' : 'Merken',
      disabled: online.disabled,
      hint: online.hint,
    });
  options.push({ value: 'share', label: 'Teilen' });
  if (selection.option) options.push(selection.option);

  const run = (action: Action) => {
    if (action === 'plan' || action === 'route') setWindow(action);
    else if (action === 'website' && website) openLink(website);
    else if (action === 'remember' && item.kind === 'activity') toggleRemembered(item.entry);
    // Within the tap: the browser asks for that.
    else if (action === 'share') void shareTarget({ kind: item.kind, id: item.entry.id });
    else if (action === 'selection') selection.run();
  };
  return (
    <>
      <Menu<Action>
        trigger="icon"
        icon="ellipsis"
        iconSize={44}
        label="Mehr"
        accessibilityLabel={`Mehr zu ${entryName(item)}`}
        options={options}
        onChange={run}
        testID={props.testID}
      />
      {window === 'plan' && item.kind === 'recipe' ? (
        <PlanRecipeSheet recipe={item.entry} onClose={close} />
      ) : null}
      {window === 'plan' && item.kind !== 'recipe' ? (
        <PlanPlaceSheet kind={item.kind} place={item.entry} onClose={close} />
      ) : null}
      {window === 'route' && place ? (
        <RouteSheet restaurant={place} visible onClose={close} />
      ) : null}
    </>
  );
}
