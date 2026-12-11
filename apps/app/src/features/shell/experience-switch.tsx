import { IconButton } from '@housekeeping/ui';

import { OTHER_EXPERIENCE } from '@/lib/app-variant';
import { openOtherApp } from '@/lib/open-link';

/**
 * „Zu Zuhause“ in Sport, „Zu Sport“ in Zuhause (spec 0152, REQ-007; S-14): one tap in the head,
 * the other app's sign as its icon. It opens the other build's address like the link in the
 * settings (spec 0110, REQ-004), in the browser in the same tab (spec 0156, REQ-006); there is
 * only one target, so no menu (Entscheidung 4).
 */
export function ExperienceSwitch() {
  return (
    <IconButton
      icon={OTHER_EXPERIENCE.icon}
      label={OTHER_EXPERIENCE.label}
      onPress={() => openOtherApp(OTHER_EXPERIENCE.url)}
      testID="experience-switch"
    />
  );
}
