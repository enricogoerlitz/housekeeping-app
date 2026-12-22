import { act, renderHook } from '@testing-library/react';
import type { LayoutChangeEvent } from 'react-native';
import { describe, expect, it } from 'vitest';

import { useTitleFit } from './use-title-fit';

const layout = (width: number) =>
  ({ nativeEvent: { layout: { x: 0, y: 0, width, height: 40 } } }) as LayoutChangeEvent;

describe('useTitleFit', () => {
  it('spec 0167, AC-022 (TF-14): once on its own line, a title stays there while the actions change', () => {
    const { result, rerender } = renderHook(
      (props: { title: string }) =>
        useTitleFit({ padding: 32, gap: 12, actions: 2, centred: true, keepBelow: props.title }),
      { initialProps: { title: 'Einplanen' } },
    );
    (result.current.titleRef as { current: unknown }).current = { scrollWidth: 90 };
    act(() => {
      result.current.onRow(layout(402));
      result.current.onTitle(layout(90));
      result.current.onAction(0)(layout(70));
      result.current.onAction(1)(layout(250));
    });
    expect(result.current.ownLine).toBe(true);
    // A chip makes the action short ("Einplanen"): the head stays as it is.
    act(() => result.current.onAction(1)(layout(70)));
    expect(result.current.ownLine).toBe(true);
    // Another title (another step) is measured anew.
    rerender({ title: 'Übung wählen' });
    expect(result.current.ownLine).toBe(false);
  });

  it('spec 0180, AC-020 (F8-11): back from a step, the head measured for the step does not keep the title below', () => {
    const { result, rerender } = renderHook(
      (props: { title: string }) =>
        useTitleFit({ padding: 32, gap: 12, actions: 2, centred: true, keepBelow: props.title }),
      { initialProps: { title: 'Artikel bearbeiten' } },
    );
    const title = result.current.titleRef as { current: unknown };
    title.current = { scrollWidth: 140 };
    act(() => {
      result.current.onRow(layout(402));
      result.current.onTitle(layout(140));
      result.current.onAction(0)(layout(80));
      result.current.onAction(1)(layout(50));
    });
    expect(result.current.ownLine).toBe(false);
    // "Zusammenführen mit …": a long title, it goes below.
    rerender({ title: 'Zusammenführen mit R8 Kerze und mehr' });
    title.current = { scrollWidth: 300 };
    act(() => result.current.onTitle(layout(300)));
    expect(result.current.ownLine).toBe(true);
    // "Zurück": the old title, still with the step's sizes for a frame, then measured anew.
    rerender({ title: 'Artikel bearbeiten' });
    title.current = { scrollWidth: 140 };
    act(() => result.current.onTitle(layout(140)));
    expect(result.current.ownLine).toBe(false);
  });
});
