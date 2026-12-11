import { useRouter } from "@tanstack/react-router";
import { bindAppCommands, createPersonConfirmationGate } from "@maroni/components";
import { CommandError } from "@maroni/core";
import { useMaroniStore } from "@maroni/state";
import {
  type PropsWithChildren,
  type ReactElement,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { desktopCommands } from "./desktopCommands";
import { type DesktopCommandHost } from "./host";
import { desktopStateSnapshot } from "./snapshot";

/** The modal context of the screen on show: the one of the open wallet's layout. */
type ModalPort = {
  openWith: (
    content: ReactElement,
    options: { modalId: string; closeOnOverlayClick?: boolean; onClose?: () => void }
  ) => Promise<void>;
  activeModalId: string | null;
};

const ModalPortContext = createContext<(port: ModalPort | null) => void>(() => undefined);

/**
 * Connects the desktop app's commands and state to `window.maroniApi` while it is mounted. It
 * sits inside the router, above every screen. The modal context belongs to the layout of an open
 * wallet, which hands it over with `useCommandModalPort`.
 */
export const CommandBus = ({ children }: PropsWithChildren) => {
  const store = useMaroniStore();
  const router = useRouter();
  const modal = useRef<ModalPort | null>(null);
  const [modalWatchers] = useState(() => new Set<() => void>());

  // A change of the open modal is a change of the state snapshot.
  const setModalPort = useCallback(
    (port: ModalPort | null) => {
      modal.current = port;
      for (const notify of modalWatchers) {
        notify();
      }
    },
    [modalWatchers]
  );

  useEffect(() => {
    const host: DesktopCommandHost = {
      getState: store.getState,
      getPath: () => router.state.location.pathname,
      navigate: async to => {
        await router.navigate({ to });
      },
      isModalOpen: () => (modal.current?.activeModalId ?? null) !== null,
      openModal: async (content, options) => {
        if (modal.current === null) {
          throw new CommandError("No dialog can be opened on this screen.");
        }
        return modal.current.openWith(content, options);
      },
    };
    return bindAppCommands(window, {
      commands: desktopCommands,
      host,
      sensitiveGate: createPersonConfirmationGate(() => modal.current?.openWith),
      getSnapshot: () =>
        desktopStateSnapshot(store.getState(), modal.current?.activeModalId ?? null),
      watch: onChange => {
        const subscription = store.subscribe(onChange);
        modalWatchers.add(onChange);
        return () => {
          subscription.unsubscribe();
          modalWatchers.delete(onChange);
        };
      },
    });
  }, [store, router, modalWatchers]);

  return <ModalPortContext value={setModalPort}>{children}</ModalPortContext>;
};

/** Lets the commands open modals in the given modal context while the caller is mounted. */
export const useCommandModalPort = (
  openWith: ModalPort["openWith"],
  activeModalId: string | null
) => {
  const setModalPort = useContext(ModalPortContext);
  useLayoutEffect(() => {
    setModalPort({ openWith, activeModalId });
  }, [setModalPort, openWith, activeModalId]);
  useLayoutEffect(() => () => setModalPort(null), [setModalPort]);
};
