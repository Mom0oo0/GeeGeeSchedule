/**
 * Focus outlines are for people moving through the page with the keyboard. This marks the page
 * while the Tab key is in use and clears the mark at the next click or touch, so the stylesheet
 * shows the outline only then (`:root[data-keyboard] :focus-visible`).
 *
 * Browsers decide this themselves for buttons, but they always outline a focused text field or
 * select, and a control focused by script after typing, which reads as a stray box on click.
 */
export function trackKeyboardFocus(root: HTMLElement = document.documentElement): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Tab') root.dataset.keyboard = '';
  };
  const onPointerDown = () => {
    delete root.dataset.keyboard;
  };
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('pointerdown', onPointerDown, true);
  return () => {
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('pointerdown', onPointerDown, true);
  };
}
