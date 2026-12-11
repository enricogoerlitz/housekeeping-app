import { useCurrentMemberId, useMembers, useSportColors } from '@housekeeping/api';
import {
  peopleShown,
  sportPersonFilter,
  type Id,
  type SportPersonFilter,
} from '@housekeeping/core';
import { ChoiceChips, Menu, useBreakpoint } from '@housekeeping/ui';

import { useSettings } from '@/lib/settings';

// The person filter of Sport (spec 0137, REQ-006, Entscheidung 10): „Alle · Nur ich · Nadja“ on
// „Heute“ and „Fortschritt“, kept on the device per signed-in person, „Alle“ unless chosen. Spec
// 0136 builds the filter for all Sport pages; it can take this hook and component as they are.

export interface SportPeople {
  filter: SportPersonFilter;
  setFilter: (filter: SportPersonFilter) => void;
  /** The people the page shows: me first, then the others; or the one chosen. */
  shown: Id[];
  me: Id;
  /** More than one member: only then is there a filter, and a duel. */
  several: boolean;
  options: { value: SportPersonFilter; label: string; dot?: string }[];
}

export function useSportPeople(): SportPeople {
  const me = useCurrentMemberId();
  const members = useMembers();
  const colors = useSportColors();
  const settings = useSettings();
  const memberIds = members.map((member) => member.id);
  const filter = sportPersonFilter(settings.sportPersonFilters[me], memberIds);
  const others = members.filter((member) => member.id !== me);
  return {
    filter,
    setFilter: (next) =>
      settings.update({ sportPersonFilters: { ...settings.sportPersonFilters, [me]: next } }),
    shown: peopleShown(filter, memberIds, me),
    me,
    several: members.length > 1,
    options: [
      { value: 'all', label: 'Alle' },
      { value: me, label: 'Nur ich', dot: colors[me] },
      ...others.map((member) => ({ value: member.id, label: member.name, dot: colors[member.id] })),
    ],
  };
}

/**
 * Wider screens: chips with the person's colour, a radio group (`${testID}-all`, `-<id>`). Phones: the button „Alle ▾“ with
 * a menu. Nothing with one member.
 */
export function SportPersonFilterControl(props: { people: SportPeople; testID: string }) {
  const { isPhone } = useBreakpoint();
  const { people } = props;
  if (!people.several) return null;
  const current = people.options.find((option) => option.value === people.filter);
  if (isPhone) {
    return (
      <Menu
        label={current?.label ?? 'Alle'}
        accessibilityLabel={`Personen: ${current?.label ?? 'Alle'}`}
        options={people.options.map((option) => ({ value: option.value, label: option.label }))}
        value={people.filter}
        onChange={people.setFilter}
        testID={props.testID}
      />
    );
  }
  return (
    <ChoiceChips
      options={people.options}
      value={people.filter}
      onChange={people.setFilter}
      label="Personen"
      testID={props.testID}
    />
  );
}
