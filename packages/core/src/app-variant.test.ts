import { describe, expect, it } from 'vitest';

import { isSportPath, parseAppVariant, variantRedirect } from './app-variant';

const ORIGINS = {
  home: 'https://test.house.kuschel-nest.de',
  sport: 'https://test.sport.kuschel-nest.de',
};

describe('app variant (spec 0110, REQ-007)', () => {
  it('AC-023: unset is Housekeeping, an unknown value throws', () => {
    expect(parseAppVariant(undefined)).toBe('home');
    expect(parseAppVariant('')).toBe('home');
    expect(parseAppVariant('sport')).toBe('sport');
    expect(() => parseAppVariant('sprot')).toThrow(/sprot/);
  });

  it('AC-006: only /sport and the addresses below it are Sport pages', () => {
    expect(isSportPath('/sport')).toBe(true);
    expect(isSportPath('/sport/einstellungen')).toBe(true);
    expect(isSportPath('/sportverein')).toBe(false);
    expect(isSportPath('/')).toBe(false);
  });

  it('AC-021: the Sport build leads /, /liste and /kalender to /sport', () => {
    for (const path of ['/', '/liste', '/kalender', '/sportverein'])
      expect(variantRedirect('sport', path, '', ORIGINS)).toEqual({
        kind: 'internal',
        href: '/sport',
      });
  });

  it('AC-021: the Sport build stays on its own pages', () => {
    expect(variantRedirect('sport', '/sport', '', ORIGINS)).toEqual({ kind: 'none' });
    expect(variantRedirect('sport', '/sport/einstellungen', '', ORIGINS)).toEqual({ kind: 'none' });
  });

  it('AC-022: Housekeeping sends /sport/** to the Sport address with the same path', () => {
    expect(variantRedirect('home', '/sport/einstellungen', '?a=1', ORIGINS)).toEqual({
      kind: 'external',
      url: 'https://test.sport.kuschel-nest.de/sport/einstellungen?a=1',
    });
    expect(variantRedirect('home', '/sport', '', ORIGINS)).toEqual({
      kind: 'external',
      url: 'https://test.sport.kuschel-nest.de/sport',
    });
  });

  it('AC-022: Housekeeping keeps every other address, /sportverein too', () => {
    for (const path of ['/', '/liste', '/sportverein', '/einstellungen'])
      expect(variantRedirect('home', path, '', ORIGINS)).toEqual({ kind: 'none' });
  });
});
