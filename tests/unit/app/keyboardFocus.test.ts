// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { trackKeyboardFocus } from '@/lib/keyboardFocus';

const root = document.documentElement;
const press = (key: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key }));
// jsdom has no PointerEvent; the listener only needs the event's type.
const click = () => window.dispatchEvent(new Event('pointerdown'));

let stop: (() => void) | undefined;
afterEach(() => {
  stop?.();
  delete root.dataset.keyboard;
});

describe('trackKeyboardFocus', () => {
  it('marks the page while Tab is used and clears the mark at the next click', () => {
    stop = trackKeyboardFocus();
    expect(root.hasAttribute('data-keyboard')).toBe(false);
    press('Tab');
    expect(root.hasAttribute('data-keyboard')).toBe(true);
    click();
    expect(root.hasAttribute('data-keyboard')).toBe(false);
  });

  it('does not mark the page for typing or other keys', () => {
    stop = trackKeyboardFocus();
    for (const key of ['a', 'Enter', 'ArrowDown', 'Escape', '/']) press(key);
    expect(root.hasAttribute('data-keyboard')).toBe(false);
  });

  it('stops listening when asked', () => {
    trackKeyboardFocus()();
    press('Tab');
    expect(root.hasAttribute('data-keyboard')).toBe(false);
  });
});
