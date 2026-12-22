import { describe, expect, it } from 'vitest';

import { unsentAfterReloadText } from './pending-text';

describe('unsentAfterReloadText', () => {
  it('AC-017: one change reads in the singular', () => {
    expect(unsentAfterReloadText(1)).toBe('1 Änderung wird nach dem Neu laden gesendet');
  });
  it('AC-017: several changes read in the plural', () => {
    expect(unsentAfterReloadText(3)).toBe('3 Änderungen werden nach dem Neu laden gesendet');
  });
  it('AC-017: nothing waiting says nothing', () => {
    expect(unsentAfterReloadText(0)).toBeUndefined();
  });
});
