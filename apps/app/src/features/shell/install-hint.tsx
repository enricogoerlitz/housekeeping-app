import { isAppleTouchDevice } from '@housekeeping/core';
import { IconButton, Notice } from '@housekeeping/ui';
import { useSyncExternalStore } from 'react';
import { Platform, View } from 'react-native';

import { installedWebApp } from '@/lib/installed-web-app';
import { useSettings } from '@/lib/settings';

const INSTALL_HINT =
  'Tipp: Über Teilen → Zum Home-Bildschirm bleibt die App auch offline verlässlich.';

/**
 * iOS Safari may evict the storage of a website that is not on the home screen (spec 0003,
 * platforms). True on iPhone and iPad in the browser, false once installed as a web app.
 */
function isIosBrowserTab(): boolean {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
  return isAppleTouchDevice(navigator) && !installedWebApp();
}

// Spec 0200, REQ-008 (SH11-15): a dark full view (Sport's „Im Studio“, Zirkel-Timer) shows no
// light tip above it; it comes back with the page behind.
let immersive = 0;
const immersiveListeners = new Set<() => void>();
const emitImmersive = () => immersiveListeners.forEach((listener) => listener());

/** Hides the tip while a dark full view is in front; call the returned function on leaving. */
export function holdImmersive(): () => void {
  immersive += 1;
  emitImmersive();
  return () => {
    immersive -= 1;
    emitImmersive();
  };
}

function subscribeImmersive(listener: () => void): () => void {
  immersiveListeners.add(listener);
  return () => immersiveListeners.delete(listener);
}

export function useInstallHintVisible(): boolean {
  const settings = useSettings();
  const dark = useSyncExternalStore(
    subscribeImmersive,
    () => immersive > 0,
    () => false,
  );
  return !settings.installHintDismissed && isIosBrowserTab() && !dark;
}

/** The one-time tip to add the app to the home screen; closing it is remembered on the device. */
export function InstallHint() {
  const settings = useSettings();
  const visible = useInstallHintVisible();
  if (!visible) return null;
  // Above the page, outside its `main`: a named region, so no text stands outside a landmark
  // (spec 0194, REQ-013).
  return (
    <View role="region" aria-label="Tipp zum Installieren">
      <Notice
        icon="info"
        text={INSTALL_HINT}
        testID="install-hint"
        action={
          <IconButton
            icon="x"
            label="Tipp schließen"
            size={32}
            onPress={() => settings.update({ installHintDismissed: true })}
            testID="install-hint-close"
          />
        }
      />
    </View>
  );
}
