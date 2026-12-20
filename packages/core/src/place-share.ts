import type { GeoPoint } from './types';

// "Mit Freunden teilen" (spec 0162, REQ-010): a short text about a restaurant or an activity —
// name, address, a map link — for friends outside the app. No link into the app.

export interface PlaceShareInput {
  name: string;
  placeName?: string;
  address?: string;
  location?: GeoPoint;
  mapsUrl?: string;
}

const MAPS_SEARCH = 'https://www.google.com/maps/search/?api=1&query=';

function mapsLink(place: PlaceShareInput): string {
  if (place.mapsUrl?.trim()) return place.mapsUrl.trim();
  // Name and address find the place itself in Google Maps; bare coordinates only drop a pin.
  const address = place.address?.trim();
  if (address) return `${MAPS_SEARCH}${encodeURIComponent(`${place.name}, ${address}`)}`;
  if (place.location) return `${MAPS_SEARCH}${place.location.lat},${place.location.lng}`;
  return `${MAPS_SEARCH}${encodeURIComponent(place.name)}`;
}

/** The title and the text for the share menu of the device. */
export function placeShareText(place: PlaceShareInput): { title: string; text: string } {
  const placeName = place.placeName?.trim();
  const address = place.address?.trim();
  const lines = [
    place.name,
    placeName && placeName !== place.name ? placeName : undefined,
    address,
    mapsLink(place),
  ].filter(Boolean);
  return { title: place.name, text: lines.join('\n') };
}
