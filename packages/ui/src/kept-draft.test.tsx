// Spec 0178, REQ-003 (S7-05): a comment typed and not sent is there again when its page reopens.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { forgetKeptDrafts, useKeptDraft } from './kept-draft';

afterEach(cleanup);

describe('useKeptDraft (spec 0178, REQ-003)', () => {
  it('AC-006: the text typed on a page is there again when the page opens anew', () => {
    const first = renderHook(() => useKeptDraft('restaurant:sushi'));
    act(() => first.result.current[1]('R7c Entwurf'));
    expect(first.result.current[0]).toBe('R7c Entwurf');
    first.unmount();
    const again = renderHook(() => useKeptDraft('restaurant:sushi'));
    expect(again.result.current[0]).toBe('R7c Entwurf');
    act(() => again.result.current[1](''));
  });

  it('AC-006: sent (emptied), the field is empty the next time too', () => {
    const first = renderHook(() => useKeptDraft('activity:eislaufen'));
    act(() => first.result.current[1]('R7c Weg'));
    act(() => first.result.current[1](''));
    first.unmount();
    expect(renderHook(() => useKeptDraft('activity:eislaufen')).result.current[0]).toBe('');
  });

  it('AC-006: each page keeps its own text', () => {
    const one = renderHook(({ key }) => useKeptDraft(key), {
      initialProps: { key: 'recipe:lasagne' },
    });
    act(() => one.result.current[1]('R7c Lasagne'));
    one.rerender({ key: 'recipe:curry' });
    expect(one.result.current[0]).toBe('');
    one.rerender({ key: 'recipe:lasagne' });
    expect(one.result.current[0]).toBe('R7c Lasagne');
    act(() => one.result.current[1](''));
  });
});

describe('forgetKeptDrafts (spec 0187, REQ-001, C10-02)', () => {
  it('AC-001: after a sign-out nothing typed and not sent is there for the next account', () => {
    const typed = renderHook(() => useKeptDraft('smart-composer:liste:h1'));
    act(() => typed.result.current[1]('R10d geheim'));
    typed.unmount();
    forgetKeptDrafts();
    expect(renderHook(() => useKeptDraft('smart-composer:liste:h1')).result.current[0]).toBe('');
  });
});
