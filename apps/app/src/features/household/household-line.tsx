import { Icon, Sheet, Stack, Text, keyboardFocusRing, useTheme } from '@housekeeping/ui';
import { useRef, useState } from 'react';
import { Pressable } from 'react-native';

import { discardFirst } from '@/features/shell/confirm-dialog';

import { CreateHouseholdForm } from './household-forms';
import { HouseholdList } from './members-screen';

/**
 * "Enrico & Nadja ▾" above the title of the phone's overview, with more than one household
 * (spec 0019, REQ-007, AC-019): a tap opens "Haushalt wechseln", as the sidebar's name does on
 * wide screens. Switching works offline, it is local.
 */
export function HouseholdLine(props: { name: string }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  // Spec 0171, REQ-004 (TF-10): a typed "Neuer Haushalt" asks before ✕ drops it.
  const [typed, setTyped] = useState(false);
  const anchor = useRef(null);
  const leave = () => {
    setOpen(false);
    setTyped(false);
  };
  return (
    <>
      <Pressable
        ref={anchor}
        accessibilityRole="button"
        accessibilityLabel={`${props.name}, Haushalt wechseln`}
        onPress={() => setOpen(true)}
        testID="overview-household"
        style={(state) => [
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            alignSelf: 'flex-start',
            // Spec 0208, REQ-011 (A13-03): a long name ends in "…" before the bell.
            maxWidth: '100%',
            minHeight: 28,
            marginBottom: 2,
            borderRadius: theme.shape.radius.control,
            opacity: state.pressed ? 0.6 : 1,
          },
          keyboardFocusRing(theme, (state as { focused?: boolean }).focused),
        ]}
      >
        <Text variant="smallStrong" color="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
          {props.name}
        </Text>
        <Icon name="chevron-down" size={16} color="muted" />
      </Pressable>
      <Sheet
        visible={open}
        onClose={() => discardFirst(typed, leave)}
        title="Haushalt wechseln"
        testID="overview-household-sheet"
        // Grows with its content, so "Haushalt anlegen" shows whole (spec 0090, REQ-011).
        size="m"
      >
        <Stack gap={16}>
          <HouseholdList testIDPrefix="overview-household" onSwitched={leave} pageAnchor={anchor} />
          <CreateHouseholdForm onDirtyChange={setTyped} />
        </Stack>
      </Sheet>
    </>
  );
}
