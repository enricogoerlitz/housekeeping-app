import { SportNoticeBell } from '@/features/notices/notice-bell';
import { ProfileButton } from '@/features/shell/profile-button';

/**
 * The end of the header on Sport's tab pages on phones: the bell while something is due (spec 0141,
 * REQ-001) and the avatar for Sport's settings (spec 0110). „Zu Zuhause“ is only in the settings
 * (spec 0157, REQ-007). Wider screens have both in the sidebar.
 */
export function SportHeaderActions() {
  return (
    <>
      <SportNoticeBell />
      <ProfileButton href="/sport/einstellungen" />
    </>
  );
}
