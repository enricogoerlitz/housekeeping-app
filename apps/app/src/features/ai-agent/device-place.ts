import { Platform } from 'react-native';

// Spec 0066 kept "Zuletzt" (recent places of the agent) on this device; spec 0069 (REQ-003, Enrico
// 01.12.) dropped the place chip. What an older version stored is still removed at sign-out.

const RECENT_KEY = 'housekeeping.ki-agent.zuletzt.v1';

/** Sign-out: no place of this person stays on the device (spec 0066, AC-013). */
export function clearRecentPlaces(): void {
  if (Platform.OS !== 'web') return;
  try {
    globalThis.localStorage?.removeItem(RECENT_KEY);
  } catch {
    // Nothing kept.
  }
}
