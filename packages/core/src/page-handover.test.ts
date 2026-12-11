import { describe, expect, it } from 'vitest';

import { createPageHandover } from './page-handover';

describe('createPageHandover (spec 0128, AC-030)', () => {
  const clock = () => {
    let now = 1_000;
    return { now: () => now, advance: (ms: number) => (now += ms) };
  };

  it('AC-030: the page that opens at once takes the change, once', () => {
    const time = clock();
    const handover = createPageHandover<string>(10_000, time.now);
    handover.put('r1', 'change');
    time.advance(500);
    expect(handover.peek('r1')).toBe('change');
    expect(handover.take('r1')).toBe('change');
    expect(handover.take('r1')).toBeUndefined();
  });

  it('AC-030: a change no page took is gone later – the next normal open reads', () => {
    const time = clock();
    const handover = createPageHandover<string>(10_000, time.now);
    handover.put('r1', 'change');
    time.advance(10_001);
    expect(handover.peek('r1')).toBeUndefined();
    expect(handover.take('r1')).toBeUndefined();
  });

  it('AC-030: a new handover drops one still waiting for another entry', () => {
    const handover = createPageHandover<string>(10_000, clock().now);
    handover.put('r1', 'first');
    handover.put('r2', 'second');
    expect(handover.peek('r1')).toBeUndefined();
    expect(handover.take('r2')).toBe('second');
  });

  it('clear drops what waits', () => {
    const handover = createPageHandover<string>(10_000, clock().now);
    handover.put('r1', 'change');
    handover.clear();
    expect(handover.take('r1')).toBeUndefined();
  });
});
