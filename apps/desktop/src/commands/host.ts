import { type MaroniStore } from "@maroni/state";
import { type ReactElement } from "react";

/** The screens the desktop app's navigation commands show. */
export type DesktopNavRoute = "/home" | "/tokens" | "/nfts" | "/operations";

/** The screens the desktop app's commands show. */
export type DesktopRoute = DesktopNavRoute | "/batch" | "/settings";

export type OpenModalOptions = {
  /** What `window.maroniApi.state().activeModal` reports while the modal is open. */
  modalId: string;
  motionPreset?: "none";
  size?: "palette";
};

/** What the desktop app's commands reach the app through. */
export type DesktopCommandHost = {
  readonly getState: MaroniStore["getState"];
  /** Whether the vault keeps a stored wallet closed: the lock screen shows. */
  readonly isLocked: () => boolean;
  /**
   * Whether the vault has the wallet open. Not yet while a new wallet's first account is being
   * saved, though the store already holds it.
   */
  readonly isOpen: () => boolean;
  /**
   * Locks the open wallet as Lock Maroni does: the page reloads to the lock screen. Does nothing
   * while no wallet is open, or while a lock is under way.
   */
  readonly lock: () => Promise<void>;
  /** The path of the screen the router shows. */
  readonly getPath: () => string;
  readonly navigate: (to: DesktopRoute) => Promise<void>;
  /**
   * Whether a modal or a drawer is open; the commands open none on top of another, and change no
   * screen behind one.
   */
  readonly isModalOpen: () => boolean;
  /**
   * Opens a modal on the screens of an open wallet, which hold the modal context. Elsewhere there
   * is none to open it in, and this throws.
   */
  readonly openModal: (content: ReactElement, options: OpenModalOptions) => Promise<void>;
  /** Scrolls the element with this id into view, once the screen shows it. */
  readonly scrollTo: (elementId: string) => Promise<void>;
};
