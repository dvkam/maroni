// Two seconds of frames: longer than a dialog takes to close, also with motion reduced.
const MAX_FRAMES = 120;

/**
 * Moves focus to an element once a confirmation dialog has finished closing. When the dialog is
 * gone it gives focus back to the button that opened it, in a task of its own; when the dialog's
 * action removed that button, it picks whatever had focus before, which is not where the person
 * was. This waits until the dialog has left the page and that task has run, then focuses the
 * element.
 */
export const focusAfterDialog = (find: () => HTMLElement | null | undefined) => {
  // The dialog, and its button that had focus, may be gone already by the time this runs. A
  // dialog that holds the element, such as a drawer, is not the one to wait for.
  const focused = document.activeElement?.closest('[role="dialog"]') ?? null;
  const target = find();
  const dialog =
    target !== null && target !== undefined && focused?.contains(target) ? null : focused;
  const settle = (framesLeft: number) => {
    if (dialog?.isConnected === true && framesLeft > 0) {
      requestAnimationFrame(() => settle(framesLeft - 1));
      return;
    }
    find()?.focus();
  };
  // A frame comes after the dialog's own task.
  requestAnimationFrame(() => settle(MAX_FRAMES));
};
