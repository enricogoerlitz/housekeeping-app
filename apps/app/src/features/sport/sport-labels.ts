import { useMembersById } from '@housekeeping/api';
import type { SportIcon } from '@housekeeping/core';
import type { IconName } from '@housekeeping/ui';
import { useMemo } from 'react';

/** Every symbol of the sport list is in the app's icon set; this fails to compile otherwise. */
export function sportIcon(icon: SportIcon): IconName {
  return icon;
}

/** The members' names by id, for „Person · …“ (spec 0111, REQ-004). */
export function useMemberNames(): Record<string, string> {
  const members = useMembersById();
  return useMemo(
    () => Object.fromEntries(Object.values(members).map((member) => [member.id, member.name])),
    [members],
  );
}
