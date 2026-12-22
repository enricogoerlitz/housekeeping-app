import { useRef } from 'react';
import { Platform } from 'react-native';

type KeyEvent = { key: string; preventDefault: () => void };

const STEPS: Partial<Record<string, number>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/**
 * Spec 0194, REQ-004 (Y11-04, Y11-13): a radio group as the ARIA pattern has it: one tab stop on
 * the chosen option (the first without one), arrows choose and focus the neighbour, round at
 * the ends. Spread `item(value, index)` onto each option's Pressable (web only; native ignores it).
 */
export function useRadioKeys<T>(
  values: readonly T[],
  value: T | undefined,
  onChange: (next: T) => void,
  disabled?: boolean,
) {
  const nodes = useRef(new Map<number, { focus?: () => void }>());
  const chosen = value === undefined ? -1 : values.indexOf(value);
  const stop = Math.max(0, chosen);
  return (option: T, index: number): object => {
    if (Platform.OS !== 'web') return {};
    return {
      ref: (node: { focus?: () => void } | null) => {
        if (node) nodes.current.set(index, node);
        else nodes.current.delete(index);
      },
      tabIndex: index === stop ? 0 : -1,
      onKeyDown: (event: KeyEvent) => {
        const step = STEPS[event.key];
        if (step === undefined || disabled || values.length === 0) return;
        event.preventDefault();
        const next = (index + step + values.length) % values.length;
        const target = values[next];
        if (target === undefined) return;
        if (target !== option || chosen !== next) onChange(target);
        nodes.current.get(next)?.focus?.();
      },
    };
  };
}
