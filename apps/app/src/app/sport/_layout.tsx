import { ExperienceTabs } from '@/features/shell/experience-tabs';
import {
  SPORT_ADD_KEY,
  SPORT_NAV,
  SPORT_OFFLINE_TEXT,
  SPORT_SCREENS,
  SPORT_SECTION_OF_KEY,
  SportSidebar,
} from '@/features/sport/sport-nav';
import { TimerBar } from '@/features/sport/timer-bar';
import { TimerProvider } from '@/features/sport/timer-context';
import { useWorkoutSheet, WorkoutSheetProvider } from '@/features/sport/workout-sheet';

/**
 * Sport (spec 0110, REQ-001; spec 0111, REQ-002): its pages under /sport in the shared frame; the
 * timer runs across them (spec 0131).
 */
export default function SportLayout() {
  return (
    <TimerProvider>
      <WorkoutSheetProvider>
        <SportTabs />
      </WorkoutSheetProvider>
    </TimerProvider>
  );
}

function SportTabs() {
  const sheet = useWorkoutSheet();
  return (
    <ExperienceTabs
      sectionOfKey={SPORT_SECTION_OF_KEY}
      nav={SPORT_NAV}
      screens={SPORT_SCREENS}
      renderSidebar={(props) => <SportSidebar {...props} />}
      // Spec 0131, REQ-010: the bar back to a running timer, over the tab bar.
      renderAboveBar={() => <TimerBar />}
      onAction={(key) => {
        if (key === SPORT_ADD_KEY) sheet.open({});
      }}
      offlineText={SPORT_OFFLINE_TEXT}
    />
  );
}
