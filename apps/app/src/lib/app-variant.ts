import { parseAppVariant, type WebOrigins } from '@housekeeping/core';

// Spec 0110, REQ-007 (ADR-0025): which of the two web builds this is, and the two addresses of the
// environment. Expo inlines EXPO_PUBLIC_* only for static `process.env.NAME` reads, so they are
// read here. An unknown variant stops the app at start; a deployed build without the addresses
// too (the build checks them first, scripts/app-variant.mjs). Only against a local Supabase do the
// local dev ports stand in (decision 5).

export const APP_VARIANT = parseAppVariant(process.env.EXPO_PUBLIC_APP_VARIANT);
export const IS_SPORT = APP_VARIANT === 'sport';

const LOCAL_DEFAULTS: WebOrigins = {
  home: 'http://localhost:8081',
  sport: 'http://localhost:8082',
};

function localSupabase(): boolean {
  try {
    const host = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').hostname;
    return host === 'localhost' || host === '127.0.0.1';
  } catch {
    return false;
  }
}

function webOrigin(name: string, value: string | undefined, local: string): string {
  const trimmed = value?.trim();
  if (trimmed) return trimmed;
  if (localSupabase()) return local;
  throw new Error(`${name} is not set`);
}

export const WEB_ORIGINS: WebOrigins = {
  home: webOrigin(
    'EXPO_PUBLIC_HOME_WEB_ORIGIN',
    process.env.EXPO_PUBLIC_HOME_WEB_ORIGIN,
    LOCAL_DEFAULTS.home,
  ),
  sport: webOrigin(
    'EXPO_PUBLIC_SPORT_WEB_ORIGIN',
    process.env.EXPO_PUBLIC_SPORT_WEB_ORIGIN,
    LOCAL_DEFAULTS.sport,
  ),
};

/** „Zu Sport“ opens Sport's start, „Zu Zuhause“ Housekeeping's (REQ-004). */
export const OTHER_EXPERIENCE = IS_SPORT
  ? { label: 'Zu Zuhause', icon: 'house' as const, url: `${WEB_ORIGINS.home}/` }
  : { label: 'Zu Sport', icon: 'dumbbell' as const, url: `${WEB_ORIGINS.sport}/sport` };
