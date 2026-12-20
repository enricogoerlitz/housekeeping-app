import { describe, expect, it } from 'vitest';

import { placeShareText } from './place-share';

describe('placeShareText (spec 0162, REQ-010)', () => {
  it('AC-024: name, address and a Google Maps link without an own link', () => {
    const share = placeShareText({ name: 'Trattoria Roma', address: 'Hauptstr. 1, Berlin' });
    expect(share.text).toContain('Trattoria Roma');
    expect(share.text).toContain('Hauptstr. 1, Berlin');
    expect(share.text).toContain(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Trattoria Roma, Hauptstr. 1, Berlin')}`,
    );
  });

  it('AC-024: with an address the search names the place, even when coordinates exist', () => {
    const share = placeShareText({
      name: 'Trattoria Roma',
      address: 'Hauptstr. 1, Berlin',
      location: { lat: 52.5, lng: 13.4 },
    });
    expect(share.text).toContain(
      `query=${encodeURIComponent('Trattoria Roma, Hauptstr. 1, Berlin')}`,
    );
  });

  it('AC-024: an own link wins, coordinates beat the name alone', () => {
    expect(placeShareText({ name: 'A', mapsUrl: 'https://maps.app.goo.gl/x' }).text).toContain(
      'https://maps.app.goo.gl/x',
    );
    expect(placeShareText({ name: 'A', location: { lat: 52.5, lng: 13.4 } }).text).toContain(
      'https://www.google.com/maps/search/?api=1&query=52.5,13.4',
    );
  });

  it('AC-025: without address and coordinates the link searches for the name', () => {
    const share = placeShareText({ name: 'Klettergarten Süd' });
    expect(share.text).toContain('Klettergarten Süd');
    expect(share.text).toContain('query=Klettergarten%20S%C3%BCd');
  });

  it('shows the place name of an activity only when it differs', () => {
    expect(placeShareText({ name: 'Baden', placeName: 'Strandbad' }).text).toContain('Strandbad');
    expect(placeShareText({ name: 'Baden', placeName: 'Baden' }).text.match(/Baden/g)).toHaveLength(
      2,
    );
  });
});
