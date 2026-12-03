import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useDropAndPaste } from './drop-paste';

/** A DataTransfer as the browser hands it over (jsdom has none). */
function transfer(files: File[], text: Record<string, string> = {}) {
  return {
    files,
    types: [...(files.length > 0 ? ['Files'] : []), ...Object.keys(text)],
    items: files.map((file) => ({ kind: 'file', getAsFile: () => file })),
    getData: (type: string) => text[type] ?? '',
    dropEffect: 'none',
  } as unknown as DataTransfer;
}

function fire(type: string, data: DataTransfer) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, type === 'paste' ? 'clipboardData' : 'dataTransfer', {
    value: data,
  });
  act(() => {
    document.dispatchEvent(event);
  });
  return event;
}

function Probe(props: {
  enabled: boolean;
  onFiles: (files: File[]) => void;
  onText?: (text: string, from: 'drop' | 'image' | 'paste') => boolean;
}) {
  const dragging = useDropAndPaste(props.enabled, props);
  return <span data-testid="probe">{dragging ? 'dragging' : 'idle'}</span>;
}

const jpeg = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'kuchen.jpg', { type: 'image/jpeg' });
const pdf = new File(['%PDF'], 'rezept.pdf', { type: 'application/pdf' });

afterEach(() => {
  document.body.innerHTML = '';
});

describe('useDropAndPaste (spec 0069, REQ-013)', () => {
  it('REQ-013: every dropped file (photos and documents) is handed over', () => {
    const onFiles = vi.fn();
    const view = render(<Probe enabled onFiles={onFiles} />);
    fire('dragover', transfer([jpeg, pdf]));
    expect(view.getByTestId('probe').textContent).toBe('dragging');
    const drop = fire('drop', transfer([jpeg, pdf]));
    expect(drop.defaultPrevented).toBe(true);
    expect(onFiles).toHaveBeenCalledWith([jpeg, pdf]);
    expect(view.getByTestId('probe').textContent).toBe('idle');
  });

  it('REQ-013: a pasted image (Copy Image) is a file; pasted text stays text unless taken', () => {
    const onFiles = vi.fn();
    const onText = vi.fn((text: string) => text.endsWith('.jpg'));
    render(<Probe enabled onFiles={onFiles} onText={onText} />);
    expect(fire('paste', transfer([jpeg])).defaultPrevented).toBe(true);
    expect(onFiles).toHaveBeenCalledWith([jpeg]);
    expect(fire('paste', transfer([], { 'text/plain': 'Hallo' })).defaultPrevented).toBe(false);
    expect(
      fire('paste', transfer([], { 'text/plain': 'https://example.com/kuchen.jpg' }))
        .defaultPrevented,
    ).toBe(true);
    expect(onText).toHaveBeenLastCalledWith('https://example.com/kuchen.jpg', 'paste');
  });

  it('REQ-013: an image dragged out of a web page arrives as its address, a link as a link', () => {
    const onFiles = vi.fn();
    const onText = vi.fn(() => true);
    render(<Probe enabled onFiles={onFiles} onText={onText} />);
    const url = 'https://example.com/bild?w=1&h=2';
    const image = transfer([], {
      'text/uri-list': url,
      'text/html': '<meta charset="utf-8"><img src="https://example.com/bild?w=1&amp;h=2" alt="">',
    });
    expect(fire('dragover', image).defaultPrevented).toBe(true);
    expect(fire('drop', image).defaultPrevented).toBe(true);
    expect(onText).toHaveBeenLastCalledWith(url, 'image');
    const link = 'https://example.com/einmal/abc';
    for (const html of [
      '',
      `<a href="${link}">Anmelden</a>`,
      `<a href="${link}"><img src="https://example.com/logo.png"></a>`,
      `<img src="${link}"> und Text`,
    ]) {
      fire('drop', transfer([], { 'text/uri-list': link, 'text/html': html }));
      expect(onText).toHaveBeenLastCalledWith(link, 'drop');
    }
    expect(onFiles).not.toHaveBeenCalled();
  });

  it('does nothing while disabled', () => {
    const onFiles = vi.fn();
    render(<Probe enabled={false} onFiles={onFiles} />);
    expect(fire('drop', transfer([jpeg])).defaultPrevented).toBe(false);
    expect(onFiles).not.toHaveBeenCalled();
  });
});
