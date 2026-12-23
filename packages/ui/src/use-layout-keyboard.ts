import { useEffect } from 'react';
import { Platform } from 'react-native';

import { isTextField } from './dom-input';
import { layoutKeyboard, type LayoutRest } from './layout-keyboard';
import { revealInScrollParent } from './scroll-reveal';

// Spec 0197, REQ-012: the page's attribute `data-layout-keyboard` while Android's keyboard is up
// (the rule in layout-keyboard.ts); it takes the tab bar and its room away.

const ATTRIBUTE = 'data-layout-keyboard';
const RULE = `html[${ATTRIBUTE}] [data-tab-bar], html[${ATTRIBUTE}] [data-bar-room] { display: none !important; }`;
// Date and time fields open a picker on Android Chrome, not the soft keyboard, so they stay out.
const PICKER_INPUTS = /^(date|time|datetime-local|month|week)$/;

/** A text field has the cursor (also for `useShortWindow`). */
export function typingInField(): boolean {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement)) return false;
  if (field.isContentEditable || field instanceof HTMLTextAreaElement) return true;
  return isTextField(field) && !PICKER_INPUTS.test(field.type);
}

let users = 0;
let stop: (() => void) | undefined;

function start(): () => void {
  if (!document.getElementById('layout-keyboard')) {
    const style = document.createElement('style');
    style.id = 'layout-keyboard';
    style.textContent = RULE;
    document.head.append(style);
  }
  const coarse = window.matchMedia?.('(pointer: coarse)');
  let rest: LayoutRest | undefined;
  let frame = 0;
  let revealing = 0;
  const read = () => {
    const height = rest?.height;
    const next = layoutKeyboard(rest, {
      width: document.documentElement.clientWidth || window.innerWidth,
      height: window.innerHeight,
      typing: typingInField(),
      coarse: coarse?.matches ?? false,
    });
    rest = next.rest;
    document.documentElement.toggleAttribute(ATTRIBUTE, next.up);
    if (next.up && height !== undefined && window.innerHeight < height) revealSoon();
  };
  // Spec 0217, REQ-005 (A15-01): the page lower for the keyboard, the field with the cursor comes
  // above it with its label, once the window has its new height; a field Chrome has scrolled into
  // view itself stays. "Zusatz" low in a calendar entry stayed behind the keyboard (emulation 9/9).
  const revealSoon = () => {
    cancelAnimationFrame(revealing);
    revealing = requestAnimationFrame(() => {
      revealing = requestAnimationFrame(() => {
        const field = document.activeElement;
        if (!(field instanceof HTMLElement) || !typingInField()) return;
        const group = field.closest('[data-field-group]');
        revealInScrollParent(group ?? field, { align: 'nearest' });
      });
    });
  };
  // After a field lost the cursor the next one may take it in the same task.
  const readSoon = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(read);
  };
  read();
  window.addEventListener('resize', read);
  document.addEventListener('focusin', read, true);
  document.addEventListener('focusout', readSoon, true);
  return () => {
    cancelAnimationFrame(frame);
    cancelAnimationFrame(revealing);
    window.removeEventListener('resize', read);
    document.removeEventListener('focusin', read, true);
    document.removeEventListener('focusout', readSoon, true);
    document.documentElement.removeAttribute(ATTRIBUTE);
  };
}

/** Watches for Android's keyboard while a tab bar is shown (web only). */
export function useLayoutKeyboard(): void {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    users += 1;
    stop ??= start();
    return () => {
      users -= 1;
      if (users === 0) {
        stop?.();
        stop = undefined;
      }
    };
  }, []);
}
