import { deleteAgentChat, useAiChats, useMembersById, useToday } from '@housekeeping/api';
import { chatMetaLine, type AiChat, type Id } from '@housekeeping/core';
import {
  EmptyState,
  List,
  ListRow,
  Menu,
  Sheet,
  Stack,
  SwipeToRemove,
  Text,
  toast,
  useBreakpoint,
} from '@housekeeping/ui';
import { useState } from 'react';

import { ConfirmDialog } from '@/features/shell/confirm-dialog';
import { errorMessage } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

// Spec 0066, REQ-008/REQ-009: "Verlauf" — the household's chats from the cache, newest first, with
// place, day and who started them. Opening one needs the network; deleting asks first and removes
// the conversation in Foundry, its answers and the row.

const OFFLINE_OPEN_HINT = 'Offline – den Chat lädst du mit Netz.';

export function HistorySheet(props: {
  activeChatId?: Id;
  onOpen: (chatId: Id) => void;
  onDeleted: (chatId: Id) => void;
  onClose: () => void;
}) {
  const chats = useAiChats();
  const today = useToday();
  const membersById = useMembersById();
  const names = Object.fromEntries(
    Object.values(membersById).map((member) => [member.id, member.name]),
  );
  const online = useOnlineOnly();
  const { isPhone } = useBreakpoint();
  const [asking, setAsking] = useState<AiChat | undefined>();

  const open = (chat: AiChat) => {
    if (online.disabled) {
      toast.show({ message: OFFLINE_OPEN_HINT });
      return;
    }
    props.onOpen(chat.id);
  };
  // Final walk-through 04.12.: the row goes at once, like every other delete; it comes back with
  // the hint when the server refuses. After success the synced list no longer has it.
  const [removing, setRemoving] = useState<ReadonlySet<Id>>(() => new Set());
  const shown = chats.filter((chat) => !removing.has(chat.id));
  const remove = (chat: AiChat) => {
    setRemoving((current) => new Set(current).add(chat.id));
    deleteAgentChat(chat.id).then(
      () => props.onDeleted(chat.id),
      (error: unknown) => {
        setRemoving((current) => {
          const next = new Set(current);
          next.delete(chat.id);
          return next;
        });
        toast.show({ message: errorMessage(error) });
      },
    );
  };

  return (
    <Sheet visible size="l" title="Verlauf" onClose={props.onClose} testID="agent-history">
      {shown.length === 0 ? (
        <EmptyState
          icon="history"
          title="Noch keine Chats"
          text="Was ihr den KI-Agenten fragt, steht hier – für alle im Haushalt."
          testID="agent-history-empty"
        />
      ) : (
        <Stack gap={12}>
          <List>
            {shown.map((chat) => (
              <SwipeToRemove
                key={chat.id}
                label="Löschen"
                enabled={isPhone && !online.disabled}
                onRemove={() => setAsking(chat)}
                testID={`agent-history-${chat.id}-swipe`}
              >
                <ListRow
                  title={chat.title}
                  subtitle={chatMetaLine(chat, names, today)}
                  selected={chat.id === props.activeChatId}
                  onPress={() => open(chat)}
                  // Review 03.12. (DESIGN, Bedienmuster): no bin in the row; swiping and its ⋯ delete.
                  controls={
                    <Menu<'delete'>
                      trigger="icon"
                      icon="ellipsis"
                      iconSize={44}
                      label="Mehr"
                      accessibilityLabel={`Mehr zu „${chat.title}“`}
                      options={[
                        {
                          value: 'delete',
                          label: 'Löschen',
                          disabled: online.disabled,
                          hint: online.hint,
                        },
                      ]}
                      onChange={() => setAsking(chat)}
                      testID={`agent-history-${chat.id}-more`}
                    />
                  }
                  testID={`agent-history-${chat.id}`}
                />
              </SwipeToRemove>
            ))}
          </List>
          <Text variant="small" color="muted">
            Die Chats gehören dem Haushalt: alle sehen sie und können sie fortsetzen.
          </Text>
        </Stack>
      )}
      {asking ? (
        <ConfirmDialog
          title="Chat löschen?"
          message={`„${asking.title}“ verschwindet für alle im Haushalt.`}
          confirmLabel="Löschen"
          onConfirm={() => {
            const chat = asking;
            setAsking(undefined);
            remove(chat);
          }}
          onCancel={() => setAsking(undefined)}
          testID="agent-history-confirm"
        />
      ) : null}
    </Sheet>
  );
}
