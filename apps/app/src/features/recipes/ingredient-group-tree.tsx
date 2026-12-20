import {
  groupCount,
  groupName,
  isGroupFolded,
  toggleFoldedGroup,
  type Id,
  type IngredientGroup,
} from '@housekeeping/core';
import { FoldGroup } from '@housekeeping/ui';
import { Fragment, type ReactNode } from 'react';

import { useSettings } from '@/lib/settings';

/** "1 Zutat", "8 Zutaten". */
export function ingredientCountLabel(count: number): string {
  return count === 1 ? '1 Zutat' : `${count} Zutaten`;
}

export interface GroupFolding {
  isFolded: (group: string) => boolean;
  toggle: (group: string) => void;
}

/**
 * Which groups of a recipe are folded, kept on this device (spec 0077, REQ-002): the reading page
 * and the edit mode share it, a reload keeps it. Also the groups of a Reisetasche or a bag of a
 * packing list, by its id (spec 0163, Entscheidung 6).
 */
export function useGroupFolding(ownerId: Id): GroupFolding {
  const { foldedGroups, update } = useSettings();
  return {
    isFolded: (group) => isGroupFolded(foldedGroups, ownerId, group),
    toggle: (group) => update({ foldedGroups: toggleFoldedGroup(foldedGroups, ownerId, group) }),
  };
}

/**
 * The ingredients by group and subgroup (spec 0077): reading page, edit mode and cooking mode show
 * the same order, each with its own rows (`children`). A group's own ingredients come before its
 * subgroups. Packstücke use it too, with their own count (spec 0163).
 */
export function IngredientGroupTree<T>(props: {
  groups: readonly IngredientGroup<T>[];
  folding: GroupFolding;
  children: (part: IngredientGroup<T>) => ReactNode;
  /** ⋯ beside the name in the edit mode. */
  action?: (group: string, level: 1 | 2 | 3) => ReactNode;
  testID: (group: string) => string;
  level?: 1 | 2 | 3;
  /** What a group holds, "3 Zutaten" by default. */
  countLabel?: (count: number) => string;
}) {
  const level = props.level ?? 1;
  return props.groups.map((part) => {
    const { group, subgroups } = part;
    if (group === undefined) return <Fragment key="">{props.children(part)}</Fragment>;
    return (
      <FoldGroup
        key={group}
        title={groupName(group)}
        note={(props.countLabel ?? ingredientCountLabel)(groupCount(part))}
        level={level}
        expanded={!props.folding.isFolded(group)}
        onToggle={() => props.folding.toggle(group)}
        expandedLabel="aufgeklappt"
        collapsedLabel="zugeklappt"
        action={props.action?.(group, level)}
        testID={props.testID(group)}
      >
        {part.items.length > 0 ? props.children(part) : null}
        {subgroups ? (
          <IngredientGroupTree {...props} groups={subgroups} level={level === 1 ? 2 : 3} />
        ) : null}
      </FoldGroup>
    );
  });
}
