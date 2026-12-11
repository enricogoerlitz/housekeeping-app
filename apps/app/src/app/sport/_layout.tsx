import { ExperienceTabs } from '@/features/shell/experience-tabs';
import {
  SPORT_ADD_KEY,
  SPORT_NAV,
  SPORT_OFFLINE_TEXT,
  SPORT_SCREENS,
  SPORT_SECTION_OF_KEY,
  SportSidebar,
} from '@/features/sport/sport-nav';
import { TogetherProvider } from '@/features/sport/together';
import { TimerBar } from '@/features/sport/timer-bar';
import { TimerProvider } from '@/features/sport/timer-context';
import { TrainingBar } from '@/features/sport/training-bar';
import { TrainingStartProvider, useTrainingStart } from '@/features/sport/training-start';
import { WorkoutSheetProvider } from '@/features/sport/workout-sheet';

/**
 * Sport (spec 0110, REQ-001; spec 0111, REQ-002): its pages under /sport in the shared frame; the
 * timer runs across them (spec 0131), ⊕ starts a training (spec 0132).
 */
export default function SportLayout() {
  return (
    <TimerProvider>
      <WorkoutSheetProvider>
        <TrainingStartProvider>
          <TogetherProvider>
            <SportTabs />
          </TogetherProvider>
        </TrainingStartProvider>
      </WorkoutSheetProvider>
    </TimerProvider>
  );
}

function SportTabs() {
  const start = useTrainingStart();
  return (
    <ExperienceTabs
      sectionOfKey={SPORT_SECTION_OF_KEY}
      nav={SPORT_NAV}
      screens={SPORT_SCREENS}
      renderSidebar={(props) => <SportSidebar {...props} />}
      // Spec 0132, REQ-002; spec 0131, REQ-010: the bars back to a running training and timer.
      renderAboveBar={() => (
        <>
          <TrainingBar />
          <TimerBar />
        </>
      )}
      onAction={(key) => {
        if (key === SPORT_ADD_KEY) start.open();
      }}
      offlineText={SPORT_OFFLINE_TEXT}
    />
  );
}
