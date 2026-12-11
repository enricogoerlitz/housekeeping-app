import { SportNoticeBell } from '@/features/notices/notice-bell';
import { ExperienceSwitch } from '@/features/shell/experience-switch';
import { ProfileButton } from '@/features/shell/profile-button';

/**
 * The end of the header on Sport's tab pages on phones: the bell while something is due (spec 0141,
 * REQ-001), „Zu Zuhause“ (spec 0152, REQ-007) and the avatar for Sport's settings (spec 0110).
 * Wider screens have all three in the sidebar.
 */
export function SportHeaderActions() {
  return (
    <>
      <SportNoticeBell />
      <ExperienceSwitch />
      <ProfileButton href="/sport/einstellungen" />
    </>
  );
}
