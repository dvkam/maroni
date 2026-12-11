import { useAsyncActionHandler } from "@maroni/state";
import { type ComponentType, useEffect } from "react";

import { useDynamicModalContext } from "../components/DynamicDisclosure";

type ShortcutEvent = Pick<
  KeyboardEvent,
  "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "defaultPrevented" | "repeat"
>;

/** What the search is called, on its button and its field. */
export const ASSET_SEARCH_LABEL = "Search tokens and NFTs";

// iPadOS reports itself as a Mac.
const isApple = (userAgent: string) => /Mac|iPhone|iPad|iPod/.test(userAgent);

/**
 * The key that opens the asset search: Cmd+K on Apple devices, Ctrl+K elsewhere. On a Mac,
 * Ctrl+K stays with text fields, where it deletes to the end of the line.
 */
export const assetSearchShortcut = (userAgent = navigator.userAgent) =>
  isApple(userAgent)
    ? { label: "⌘K", ariaKeyShortcuts: "Meta+K", modifier: "metaKey" as const }
    : { label: "Ctrl+K", ariaKeyShortcuts: "Control+K", modifier: "ctrlKey" as const };

export const isAssetSearchShortcut = (event: ShortcutEvent, userAgent = navigator.userAgent) => {
  const { modifier } = assetSearchShortcut(userAgent);
  const other = modifier === "metaKey" ? "ctrlKey" : "metaKey";
  return (
    event.key.toLowerCase() === "k" &&
    event[modifier] &&
    !event[other] &&
    !event.altKey &&
    !event.shiftKey
  );
};

/**
 * Whether a modal dialog or drawer is open. Toasts and popovers are dialogs too, but not modal
 * ones, so they do not count.
 */
export const isModalDialogOpen = (page: Document) =>
  page.querySelector('[aria-modal="true"]:not([data-closed])') !== null;

/**
 * Returns a function that opens the asset search over the wallet, unless another dialog is open.
 * `loadDialog` downloads the app's search dialog: its code and the search come the first time it
 * opens, not with the app.
 */
export const useAssetSearchOpener = (loadDialog: () => Promise<ComponentType>) => {
  const { openWith } = useDynamicModalContext();
  const { handleAsyncAction } = useAsyncActionHandler();

  return async () =>
    handleAsyncAction(async () => {
      if (isModalDialogOpen(document)) {
        return;
      }
      const Dialog = await loadDialog();
      // Another dialog may have opened while the code was loading.
      if (isModalDialogOpen(document)) {
        return;
      }
      await openWith(<Dialog />, {
        modalId: "asset-search",
        motionPreset: "none",
        size: "palette",
      });
    });
};

/**
 * Calls `open` when the asset search shortcut is pressed anywhere on the page. The key is left
 * alone when something on the page has already handled it, when it is held down, and while a
 * modal dialog is open: the search opens over the wallet, never over another dialog.
 */
export const useAssetSearchShortcut = (open: () => unknown) => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        !isAssetSearchShortcut(event) ||
        isModalDialogOpen(document)
      ) {
        return;
      }
      // Browsers use the same key for their own search.
      event.preventDefault();
      open();
    };
    document.addEventListener("keydown", onKeyDown);

    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);
};
