import { type MaroniStore } from "@maroni/state";
import { type QueryClient } from "@tanstack/react-query";
import { type ReactElement } from "react";

// The same shape as apps/web/gallery/entry.ts, so an entry reads the same in both apps.

/** What a state's setup prepares before the screen mounts: the app's store and query cache. */
export type GalleryFixture = {
  readonly store: MaroniStore;
  readonly queryClient: QueryClient;
};

/**
 * One state of a screen. The gallery mounts `render()` the way the app shows the screen: in its
 * modal, as a page next to the app's side menu, or on its own in the window.
 */
export type GalleryState = {
  /**
   * Texts on the screen that tell this state from the others. The gallery test waits for each of
   * them before it takes the screenshot, so a state that no longer renders fails the run.
   */
  readonly texts: readonly string[];
  /** Fills the store and the query cache, or the browser's storage, before the screen mounts. */
  readonly setup?: (fixture: GalleryFixture) => Promise<unknown>;
  readonly render: () => ReactElement;
};

export type GalleryEntry = {
  /**
   * How the app shows the screen: in its modal, as a page next to the side menu, or as a screen
   * that fills the window with no side menu, such as the welcome screen before any account.
   */
  readonly opens: "modal" | "page" | "screen";
  /** For a page, the route it is at, which the side menu marks. */
  readonly path?: string;
  /**
   * Whether the gallery test checks that every control on the screen is in `window.maroniApi`,
   * as the flow tests do for the screens they reach.
   */
  readonly cataloged: boolean;
  readonly states: Readonly<Record<string, GalleryState>>;
};

/**
 * Declares a gallery entry. The file's place names it: `entries/<feature>/<screen>.tsx`.
 * The gallery test captures every state in the desktop theme at the window's default size.
 */
export const defineEntry = (entry: GalleryEntry): GalleryEntry => entry;
