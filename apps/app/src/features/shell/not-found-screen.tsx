import { Button, EmptyState, Screen, type IconName } from '@housekeeping/ui';
import { useRouter } from 'expo-router';

/**
 * An address the app does not know, or a page only development builds have (AC-059). Sport passes
 * its own way home: "Seite nicht gefunden" with the way to its "Heute" (spec 0110, AC-003).
 */
export function NotFoundScreen(props: {
  home?: { href: '/sport'; label: string; icon: IconName };
}) {
  const router = useRouter();
  const home = props.home ?? { href: '/' as const, label: 'Zur Übersicht', icon: 'sun' as const };
  return (
    <Screen testID="not-found">
      <EmptyState
        icon="map-pin"
        title={props.home ? 'Seite nicht gefunden' : 'Nicht gefunden'}
        text="Diese Seite gibt es nicht (mehr)."
      >
        <Button
          label={home.label}
          icon={home.icon}
          onPress={() => router.replace(home.href)}
          testID="not-found-home"
        />
      </EmptyState>
    </Screen>
  );
}
