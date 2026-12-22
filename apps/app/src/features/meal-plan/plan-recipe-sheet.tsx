import { addPlanEntry, createActivitySeries, useToday } from '@housekeeping/api';
import {
  defaultRepeat,
  repeatRule,
  seriesPlanButtonLabel,
  seriesRuleLabel,
  type PlanChoice,
  type Recipe,
  type RepeatDraft,
} from '@housekeeping/core';
import { useState } from 'react';

import { RepeatFields } from '@/features/activities/series-fields';

import { PlanSheet } from './plan-sheet';

/**
 * "Einplanen" on the page of a recipe or a collection (spec 0008, REQ-009, E11; spec 0023,
 * REQ-013): the shared window with the split over the variants and "Wer kocht?". With a day it
 * offers "Rhythmus" like activities and restaurants (spec 0070, AC-050).
 */
export function PlanRecipeSheet(props: {
  recipe: Recipe;
  onClose: () => void;
  /** After it was planned, e.g. to take it out of the "Auswahl" (spec 0070, AC-031). */
  onPlanned?: () => void;
}) {
  const { recipe } = props;
  const today = useToday();
  const [repeat, setRepeat] = useState<RepeatDraft>(() => defaultRepeat(today));
  const ruleFor = (choice: PlanChoice) => (choice.date ? repeatRule(repeat) : undefined);
  /** While "Einmalig" the weekday and day of month follow the chosen day. */
  const repeatFollowing = (date: string): RepeatDraft =>
    repeat.kind === 'none' ? defaultRepeat(date) : repeat;
  return (
    <PlanSheet
      title={recipe.title}
      recipe={recipe}
      onClose={props.onClose}
      changed={repeat.kind !== 'none'}
      actionLabel={(choice) => {
        const rule = ruleFor(choice);
        return rule && choice.date ? seriesPlanButtonLabel(rule, choice.date) : undefined;
      }}
      notice={(choice) => {
        const rule = ruleFor(choice);
        return rule && choice.date
          ? `„${recipe.title}“ ${seriesRuleLabel(rule, choice.date)} eingeplant`
          : undefined;
      }}
      extra={(choice) =>
        choice.date ? (
          <RepeatFields
            value={repeatFollowing(choice.date)}
            onChange={setRepeat}
            startsOn={choice.date}
            today={today}
          />
        ) : null
      }
      onPlan={(choice, split) => {
        if (!choice.slotId) return;
        const rule = ruleFor(choice);
        if (rule && choice.date) {
          createActivitySeries({
            recipeId: recipe.id,
            rule,
            startsOn: choice.date,
            ...(repeat.until ? { endsOn: repeat.until } : {}),
            slotId: choice.slotId,
            eaterIds: choice.eaterIds,
            guests: choice.guests,
          });
          props.onPlanned?.();
          return;
        }
        addPlanEntry({
          date: choice.date,
          slotId: choice.slotId,
          kind: 'recipe',
          recipeId: recipe.id,
          eaterIds: choice.eaterIds,
          guests: choice.guests,
          cookId: choice.cookId,
          portions: split?.portions,
          variants: split?.variants,
        });
        props.onPlanned?.();
      }}
    />
  );
}
