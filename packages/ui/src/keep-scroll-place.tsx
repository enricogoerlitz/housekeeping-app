import { Component, createRef, type ReactNode } from 'react';
import { View, type HostInstance } from 'react-native';

// Spec 0088, REQ-006 (U-34): a page that switches its content in place (a recipe into its editor
// and back) showed more or less above the part one was reading; the content slid by 25–40 pt, and
// after two rounds the page stood higher than before. Before the switch the first section (a child
// of the content with a test id) in the scroll area is noted, after it the area scrolls so that
// section stands where it stood, and for a few frames more, as late layout (a title that wraps)
// moves it again.

/** Frames after the switch in which the place is kept. */
const KEEP_FRAMES = 20;

interface Anchor {
  id: string;
  top: number;
  /** Its heading is what stays in place: the line one reads (review 2: "Zutaten" moved 7 pt). */
  heading: boolean;
}

function scrollAreaOf(element: HTMLElement): HTMLElement | null {
  const view = element.ownerDocument.defaultView;
  for (let node = element.parentElement; node; node = node.parentElement) {
    const overflow = view?.getComputedStyle(node).overflowY;
    if (overflow === 'auto' || overflow === 'scroll') return node;
  }
  return null;
}

function find(box: HTMLElement, id: string): HTMLElement | null {
  return box.querySelector<HTMLElement>(`[data-testid="${CSS.escape(id)}"]`);
}

/** The element of a section kept in place: its first heading, else the section itself. */
function held(section: HTMLElement, heading: boolean): HTMLElement {
  return (heading && section.querySelector<HTMLElement>('[role="heading"]')) || section;
}

/**
 * Keeps the part of `children` shown at the top of their scroll area in its place when `token`
 * changes. Only on the web, where the content is a document; elsewhere it only renders.
 */
export class KeepScrollPlace extends Component<
  { token: unknown; children: ReactNode },
  Record<string, never>
> {
  private box = createRef<HostInstance>();
  private frame: number | undefined;
  private observer: ResizeObserver | undefined;

  private element(): HTMLElement | null {
    const node = this.box.current as unknown;
    return typeof HTMLElement !== 'undefined' && node instanceof HTMLElement ? node : null;
  }

  override getSnapshotBeforeUpdate(previous: { token: unknown }): Anchor[] | null {
    if (previous.token === this.props.token) return null;
    const box = this.element();
    const area = box && scrollAreaOf(box);
    if (!box || !area) return null;
    // At the very top the page stays at the top.
    if (area.scrollTop === 0) return null;
    const top = area.getBoundingClientRect().top;
    // The sections of the content (its root's children) that reach into the area, from the top:
    // the first one found again after the switch is kept in place.
    const sections = Array.from(box.firstElementChild?.children ?? []) as HTMLElement[];
    const anchors: Anchor[] = [];
    for (const element of sections) {
      const rect = element.getBoundingClientRect();
      const id = element.dataset.testid;
      if (!id || rect.height === 0 || rect.bottom <= top) continue;
      const heading = element.querySelector<HTMLElement>('[role="heading"]');
      anchors.push({
        id,
        top: (heading ?? element).getBoundingClientRect().top,
        heading: heading !== null,
      });
    }
    return anchors;
  }

  override componentDidUpdate(_previous: unknown, _state: unknown, anchors: Anchor[] | null): void {
    const box = this.element();
    const area = box && scrollAreaOf(box);
    if (!anchors || !box || !area) return;
    const anchor = anchors.find((candidate) => find(box, candidate.id));
    if (!anchor) return;
    const keep = () => {
      const section = find(box, anchor.id);
      if (!section) return;
      const shift = held(section, anchor.heading).getBoundingClientRect().top - anchor.top;
      if (Math.abs(shift) >= 0.5) area.scrollTop += shift;
    };
    keep();
    this.stop();
    // A size change (the title of the bar wrapping) is answered before it is drawn; each frame
    // checks once more.
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(keep);
      observer.observe(box);
      if (area.firstElementChild) observer.observe(area.firstElementChild);
      this.observer = observer;
    }
    let frames = KEEP_FRAMES;
    const next = () => {
      keep();
      frames -= 1;
      if (frames > 0) this.frame = requestAnimationFrame(next);
      else this.stop();
    };
    this.frame = requestAnimationFrame(next);
  }

  private stop(): void {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.observer?.disconnect();
    this.observer = undefined;
  }

  override componentWillUnmount(): void {
    this.stop();
  }

  override render(): ReactNode {
    return <View ref={this.box}>{this.props.children}</View>;
  }
}
