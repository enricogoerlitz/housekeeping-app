import { ExperienceTabs } from '@/features/shell/experience-tabs';
import {
  SPORT_NAV,
  SPORT_SCREENS,
  SPORT_SECTION_OF_KEY,
  SportSidebar,
} from '@/features/sport/sport-nav';

/** Sport (spec 0110, REQ-001): its pages under /sport in the shared frame. */
export default function SportLayout() {
  return (
    <ExperienceTabs
      sectionOfKey={SPORT_SECTION_OF_KEY}
      nav={SPORT_NAV}
      screens={SPORT_SCREENS}
      renderSidebar={(props) => <SportSidebar {...props} />}
      noPhoneBar
    />
  );
}
