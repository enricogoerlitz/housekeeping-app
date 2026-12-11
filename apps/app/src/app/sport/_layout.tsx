import { ExperienceTabs } from '@/features/shell/experience-tabs';
import {
  SPORT_ADD_KEY,
  SPORT_NAV,
  SPORT_OFFLINE_TEXT,
  SPORT_SCREENS,
  SPORT_SECTION_OF_KEY,
  SportSidebar,
} from '@/features/sport/sport-nav';
import { useWorkoutSheet, WorkoutSheetProvider } from '@/features/sport/workout-sheet';

/** Sport (spec 0110, REQ-001; spec 0111, REQ-002): its pages under /sport in the shared frame. */
export default function SportLayout() {
  return (
    <WorkoutSheetProvider>
      <SportTabs />
    </WorkoutSheetProvider>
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
      onAction={(key) => {
        if (key === SPORT_ADD_KEY) sheet.open({});
      }}
      offlineText={SPORT_OFFLINE_TEXT}
    />
  );
}
