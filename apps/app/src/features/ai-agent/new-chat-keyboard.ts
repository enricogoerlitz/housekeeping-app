import { useOffline } from '@housekeeping/api';
import { opensNewAgentChat } from '@housekeeping/core';
import { openKeyboardNow } from '@housekeeping/ui';
import { useCallback } from 'react';

/**
 * Spec 0117, REQ-012 (Enrico 10.12.): a tap that goes to a new chat of the agent opens the keyboard
 * within the tap, since iOS opens it only then; the chat's field takes it over as the page opens
 * (`focusOnArrival`). Offline the field is locked, so no keyboard comes.
 */
export function useKeyboardForNewChat(): (href: string) => void {
  const offline = useOffline();
  return useCallback(
    (href: string) => {
      if (!offline && opensNewAgentChat(href)) openKeyboardNow();
    },
    [offline],
  );
}
