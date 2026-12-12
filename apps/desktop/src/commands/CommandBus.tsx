import { useRouter } from "@tanstack/react-router";
import {
  bindAppCommands,
  createPersonConfirmationGate,
  isModalDialogOpen,
} from "@maroni/components";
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
    options: {
      modalId: string;
      closeOnOverlayClick?: boolean;
      onClose?: () => void;
      motionPreset?: "none";
      size?: "palette";
    }
  ) => Promise<void>;
  activeModalId: string | null;
};

const ModalPortContext = createContext<(port: ModalPort | null) => void>(() => undefined);

// How long a command waits for the screen it navigated to before it gives up on an element.
const ELEMENT_WAIT_MS = 2000;

// The router has resolved the navigation once `navigate` returns; the screen renders after.
const waitForElement = async (id: string, deadline: number): Promise<HTMLElement | null> => {
  const element = document.getElementById(id);
  if (element !== null || Date.now() >= deadline) {
    return element;
  }
  await new Promise(resolve => setTimeout(resolve, 50));
  return waitForElement(id, deadline);
};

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
      // The screens' own drawers, such as an account's, are not in the modal context; like the
      // asset search shortcut, the commands find them as modal dialogs on the page.
      isModalOpen: () =>
        (modal.current?.activeModalId ?? null) !== null || isModalDialogOpen(document),
      openModal: async (content, options) => {
        if (modal.current === null) {
          throw new CommandError("No dialog can be opened on this screen.");
        }
        return modal.current.openWith(content, options);
      },
      scrollTo: async elementId => {
        const element = await waitForElement(elementId, Date.now() + ELEMENT_WAIT_MS);
        if (element === null) {
          throw new CommandError("The screen did not show what was asked for.");
        }
        element.scrollIntoView({ block: "start" });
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
