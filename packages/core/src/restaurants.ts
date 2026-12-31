import { visitsOf, type Visits } from './meal-plan';
import { normalizeText } from './text';
import type { Activity, GeoPoint, ISODate, MealPlanEntry, Restaurant } from './types';

/**
 * Spec 0237, AC-003: without a start Apple Maps adds the place as a further stop to a route still
 * open there; with one it replaces that route.
 */
const APPLE_START = 'saddr=Current%20Location';

/**
 * Route links for both map apps. Coordinates win over the name when known. An activity's place
 * name labels the destination instead of the activity's own name ("Eisstadion …", not
 * "Eislaufen"), which a map search could not find.
 */
export function routeLinks(
  place: Pick<Restaurant, 'name' | 'address' | 'location'> & Pick<Activity, 'placeName'>,
): {
  apple: string;
  google: string;
} {
  const name = place.placeName || place.name;
  const label = [name, place.address].filter(Boolean).join(', ');
  const q = encodeURIComponent(label);
  if (place.location) {
    const ll = `${place.location.lat},${place.location.lng}`;
    return {
      apple: `https://maps.apple.com/?daddr=${ll}&q=${encodeURIComponent(name)}&${APPLE_START}`,
      google: `https://www.google.com/maps/dir/?api=1&destination=${ll}`,
    };
  }
  return {
    apple: `https://maps.apple.com/?daddr=${q}&${APPLE_START}`,
    google: `https://www.google.com/maps/dir/?api=1&destination=${q}`,
  };
}

/**
 * "Route" shows only where a map link is stored (spec 0036, REQ-011): at a restaurant, an
 * activity, a plan entry and in the overview. An address alone is no destination to trust.
 */
export function showsRoute(place: { mapsUrl?: string }): boolean {
  return (place.mapsUrl ?? '').trim() !== '';
}

/**
 * An iPhone, iPod or iPad. iPadOS reports itself as a Mac; only the touch points tell it apart from
 * a Mac with a mouse.
 */
export function isAppleTouchDevice(device: {
  userAgent: string;
  maxTouchPoints?: number;
}): boolean {
  if (/iPhone|iPad|iPod/.test(device.userAgent)) return true;
  return /Macintosh/.test(device.userAgent) && (device.maxTouchPoints ?? 0) > 1;
}

/** Whether this is the web app installed on an iPhone or iPad's home screen. */
export function isInstalledIosApp(device: {
  userAgent: string;
  maxTouchPoints: number;
  standalone: boolean;
}): boolean {
  return device.standalone && isAppleTouchDevice(device);
}

/** An existing restaurant with the same normalised name, or within ~40 m of the same location. */
export function findDuplicateRestaurant(
  candidate: { name?: string; location?: GeoPoint },
  restaurants: Restaurant[],
): Restaurant | undefined {
  const name = candidate.name ? normalizeText(candidate.name) : undefined;
  return restaurants.find((restaurant) => {
    if (name && normalizeText(restaurant.name) === name) return true;
    if (candidate.location && restaurant.location) {
      const dLat = Math.abs(candidate.location.lat - restaurant.location.lat);
      const dLng = Math.abs(candidate.location.lng - restaurant.location.lng);
      return dLat < 0.0004 && dLng < 0.0006;
    }
    return false;
  });
}

/** Visits derived from the meal plan: entries of kind restaurant up to today. */
export function restaurantVisits(
  restaurantId: string,
  entries: MealPlanEntry[],
  today: ISODate,
): Omit<Visits, 'dates'> {
  const { count, lastOn, daysSince } = visitsOf('restaurant', restaurantId, entries, today);
  return { count, lastOn, daysSince };
}

/** "€€" for priceLevel 2. */
export function priceLabel(level: Restaurant['priceLevel']): string {
  return level ? '€'.repeat(level) : '';
}
