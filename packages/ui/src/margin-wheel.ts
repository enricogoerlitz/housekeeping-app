import { shownScrollNodes } from './scroll-top';

/** Whether something between `target` and the page can scroll itself (a list, a window). */
function scrollsItself(target: Element | null): boolean {
  for (let node = target; node && node !== document.body; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) {
      return true;
    }
  }
  return false;
}

/**
 * The wheel over the free margin beside a page's column scrolls the page (spec 0074, AC-006): on
 * wide screens the list is narrower than the window, and the browser would scroll nothing there.
 * Over the list itself, any other area that scrolls (a panel), or an open window, nothing changes.
 * Web only; returns the uninstall.
 */
export function installMarginWheel(): () => void {
  if (typeof document === 'undefined') return () => undefined;
  const onWheel = (event: WheelEvent) => {
    if (event.defaultPrevented || event.ctrlKey || event.deltaY === 0) return;
    const target = event.target instanceof Element ? event.target : null;
    // A window (react-native-web marks every Modal `aria-modal`) covers the page: the wheel on it
    // or its scrim never scrolls the page behind (spec 0101, review 07.12.).
    if (target?.closest('[aria-modal="true"]')) return;
    const nodes = shownScrollNodes().filter(
      (node): node is HTMLElement => node instanceof HTMLElement,
    );
    if (nodes.some((node) => target && node.contains(target))) return;
    if (scrollsItself(target)) return;
    const page = nodes[nodes.length - 1];
    if (!page) return;
    page.scrollTop += event.deltaY;
  };
  document.addEventListener('wheel', onWheel, { passive: true });
  return () => document.removeEventListener('wheel', onWheel);
}
