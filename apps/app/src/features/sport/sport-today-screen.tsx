import { useToday } from '@housekeeping/api';
import { formatLongDate } from '@housekeeping/core';
import { EmptyState, Screen, ScreenHeader, useBreakpoint } from '@housekeeping/ui';

import { ProfileButton } from '@/features/shell/profile-button';

/**
 * Sport's "Heute" (spec 0110, REQ-006): the date under the title and, until spec 0111 fills it,
 * "Noch keine Trainings". The avatar opens Sport's settings on phones; wider screens have it in
 * the sidebar.
 */
export function SportTodayScreen() {
  const { isPhone } = useBreakpoint();
  const today = useToday();
  return (
    <Screen
      testID="sport-today"
      header={
        <ScreenHeader
          title="Heute"
          subtitle={formatLongDate(today)}
          right={isPhone ? <ProfileButton href="/sport/einstellungen" /> : undefined}
          testID="sport-today-header"
        />
      }
    >
      <EmptyState
        icon="dumbbell"
        title="Noch keine Trainings"
        text="Hier stehen bald deine Trainings und die des Haushalts."
        testID="sport-today-empty"
      />
    </Screen>
  );
}
