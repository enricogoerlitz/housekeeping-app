import { NotFoundScreen } from '@/features/shell/not-found-screen';

/** An unknown address below /sport (spec 0110, AC-003): back to Sport's "Heute". */
export default function SportNotFoundRoute() {
  return <NotFoundScreen home={{ href: '/sport', label: 'Zu „Heute“', icon: 'house' }} />;
}
