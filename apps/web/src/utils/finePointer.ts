/**
 * Whether the main pointer is a mouse or trackpad. Moving focus into a field opens the keyboard on
 * a touch screen, so fields there get focus only when they are tapped. Where the media query cannot
 * be asked, the answer is no.
 */
export const hasFinePointer = (): boolean => {
  try {
    return window.matchMedia("(pointer: fine)").matches;
  } catch {
    return false;
  }
};
