import { type MaroniStore } from "@maroni/state";
import { type ReactElement } from "react";

/** The screens the desktop app's navigation commands show. */
export type DesktopNavRoute = "/home" | "/tokens" | "/nfts" | "/operations";

export type OpenModalOptions = {
  /** What `window.maroniApi.state().activeModal` reports while the modal is open. */
  modalId: string;
};

/** What the desktop app's commands reach the app through. */
export type DesktopCommandHost = {
  readonly getState: MaroniStore["getState"];
  /** The path of the screen the router shows. */
  readonly getPath: () => string;
  readonly navigate: (to: DesktopNavRoute) => Promise<void>;
  /** Whether a modal is open; the commands open none on top of another. */
  readonly isModalOpen: () => boolean;
  /**
   * Opens a modal on the screens of an open wallet, which hold the modal context. Elsewhere there
   * is none to open it in, and this throws.
   */
  readonly openModal: (content: ReactElement, options: OpenModalOptions) => Promise<void>;
};
