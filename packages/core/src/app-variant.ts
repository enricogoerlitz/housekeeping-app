// Spec 0110, REQ-007 (ADR-0025): one app, two web builds. Housekeeping (`home`) and Sport (`sport`)
// differ only in what they show: Sport shows `/sport/**`, every other address leads to `/sport`;
// Housekeeping sends `/sport/**` to the Sport address of its environment with the same path. The
// redirects run in the router, so they work offline from the service worker's store too.

export const APP_VARIANTS = ['home', 'sport'] as const;
export type AppVariant = (typeof APP_VARIANTS)[number];

/** `EXPO_PUBLIC_APP_VARIANT`: unset or empty is `home`; anything unknown throws (AC-023). */
export function parseAppVariant(value: string | undefined): AppVariant {
  const variant = value?.trim() || 'home';
  if (!(APP_VARIANTS as readonly string[]).includes(variant)) {
    throw new Error(`EXPO_PUBLIC_APP_VARIANT="${variant}" is unknown; allowed: home, sport`);
  }
  return variant as AppVariant;
}

/** `/sport` or an address below it; `/sportverein` is none (AC-006). */
export function isSportPath(pathname: string): boolean {
  return pathname === '/sport' || pathname.startsWith('/sport/');
}

export interface WebOrigins {
  home: string;
  sport: string;
}

export type VariantRedirect =
  | { kind: 'none' }
  /** Within this build. */
  | { kind: 'internal'; href: string }
  /** To the other build's address. */
  | { kind: 'external'; url: string };

/** Where the address `pathname` + `search` leads in the build `variant` (AC-021, AC-022). */
export function variantRedirect(
  variant: AppVariant,
  pathname: string,
  search: string,
  origins: WebOrigins,
): VariantRedirect {
  const sportPage = isSportPath(pathname);
  if (variant === 'sport')
    return sportPage ? { kind: 'none' } : { kind: 'internal', href: '/sport' };
  return sportPage
    ? { kind: 'external', url: `${origins.sport}${pathname}${search}` }
    : { kind: 'none' };
}
