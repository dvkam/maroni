import { type SensitiveGate } from "@maroni/core";
import { type ReactElement } from "react";

/** Shows the question in the app's modal: the modal context's `openWith`. */
export type OpenConfirmation = (
  content: ReactElement,
  options: { modalId: string; closeOnOverlayClick: boolean; onClose: () => void }
) => Promise<void>;

/** The `activeModal` of the state snapshot while the person is asked. */
export const COMMAND_CONFIRMATION_MODAL_ID = "command-confirmation";

/**
 * The confirmation gate of an app's command registry. It asks the person in the wallet's own
 * modal, where only their own click or key press on Confirm answers yes (see
 * `CommandConfirmation`). Cancelling, closing the modal and anything that takes its place answer
 * no, and so does an app that has no modal to ask in: `getOpen` returns undefined.
 *
 * The modal's code is loaded when the first question is asked.
 */
export const createPersonConfirmationGate =
  (getOpen: () => OpenConfirmation | undefined): SensitiveGate =>
  async ({ commandId, summary }) => {
    const { CommandConfirmation } = await import("./CommandConfirmation");
    // Asked after the import: the screen may have changed while the code loaded.
    const open = getOpen();
    if (open === undefined) {
      return false;
    }
    return new Promise<boolean>(resolve => {
      let isAnswered = false;
      const answer = (confirmed: boolean) => {
        if (!isAnswered) {
          isAnswered = true;
          resolve(confirmed);
        }
      };
      open(<CommandConfirmation commandId={commandId} onAnswer={answer} summary={summary} />, {
        modalId: COMMAND_CONFIRMATION_MODAL_ID,
        closeOnOverlayClick: false,
        onClose: () => answer(false),
      }).catch(() => answer(false));
    });
  };
