import { useRouter } from "@tanstack/react-router";
import {
  bindAppCommands,
  createPersonConfirmationGate,
  useDynamicModalContext,
} from "@maroni/components";
import { useHandleSession, useMaroniStore } from "@maroni/state";
import {
  type PropsWithChildren,
  createContext,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { type WalletDialogs, type WebCommandHost } from "./host";
import { webStateSnapshot } from "./snapshot";
import { webCommands } from "./webCommands";
import { lockWallet } from "../utils/lockWallet";

/** Where the unlocked wallet hands its dialogs to the commands (`useCommandWalletDialogs`). */
export const WalletDialogsContext = createContext<(dialogs: WalletDialogs | null) => void>(
  () => undefined
);

/**
 * Connects the web app's commands and state to `window.maroniApi` while it is mounted. It sits
 * inside the router and the modal provider, which the commands use, around the app.
 */
export const CommandBus = ({ children }: PropsWithChildren) => {
  const store = useMaroniStore();
  const router = useRouter();
  const { isOnboarded } = useHandleSession();
  const { openWith, activeModalId } = useDynamicModalContext();

  // The modal context changes with every render of its provider; the commands read its latest
  // value, and a change of the open modal is a change of the state snapshot.
  const modal = useRef({ openWith, activeModalId });
  const [modalWatchers] = useState(() => new Set<() => void>());
  useLayoutEffect(() => {
    modal.current = { openWith, activeModalId };
    for (const notify of modalWatchers) {
      notify();
    }
  }, [openWith, activeModalId, modalWatchers]);

  const walletDialogs = useRef<WalletDialogs | null>(null);
  const setWalletDialogs = useCallback((dialogs: WalletDialogs | null) => {
    walletDialogs.current = dialogs;
  }, []);

  useEffect(() => {
    const host: WebCommandHost = {
      getState: store.getState,
      isOnboarded,
      getPath: () => router.state.location.pathname,
      navigate: async to => {
        await router.navigate({ to });
      },
      isModalOpen: () => modal.current.activeModalId !== null,
      openModal: async (content, options) => modal.current.openWith(content, options),
      walletDialogs: () => walletDialogs.current,
      lock: lockWallet,
    };
    return bindAppCommands(window, {
      commands: webCommands,
      host,
      sensitiveGate: createPersonConfirmationGate(() => modal.current.openWith),
      getSnapshot: () =>
        webStateSnapshot(store.getState(), {
          isOnboarded: isOnboarded(),
          activeModal: modal.current.activeModalId,
        }),
      watch: onChange => {
        const subscription = store.subscribe(onChange);
        modalWatchers.add(onChange);
        return () => {
          subscription.unsubscribe();
          modalWatchers.delete(onChange);
        };
      },
    });
  }, [store, router, isOnboarded, modalWatchers]);

  return <WalletDialogsContext value={setWalletDialogs}>{children}</WalletDialogsContext>;
};
