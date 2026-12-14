import { useState, useSyncExternalStore } from "react";

import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Text,
} from "./ui";

const listeners = new Set<() => void>();
let retry: (() => void) | null = null;
let retrying = false;
let pendingSaves = 0;
const notify = () => listeners.forEach(listener => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
let queue: Promise<void> = Promise.resolve();

/** Keeps the original submission pending. A retry only saves its existing account. */
export const retryAccountSave = async (
  save: () => Promise<void>,
  mayRetry: () => boolean = () => true
): Promise<void> => {
  pendingSaves += 1;
  notify();
  const attempt = queue.then(async () => {
    for (;;) {
      try {
        await save();
        retry = null;
        retrying = false;
        notify();
        return;
      } catch (error) {
        if (!mayRetry()) {
          retry = null;
          retrying = false;
          notify();
          throw error;
        }
        await new Promise<void>(resolve => {
          retrying = false;
          retry = () => {
            if (retrying) {
              return;
            }
            retrying = true;
            notify();
            resolve();
          };
          notify();
        });
      }
    }
  });
  queue = attempt.catch(() => {});
  try {
    await attempt;
  } finally {
    pendingSaves -= 1;
    notify();
  }
};

/** Other onboarding dialogs wait until the account submission has finished saving. */
export const useAccountSavePending = () => useSyncExternalStore(subscribe, () => pendingSaves > 0);

/** Mounted once per app, above the account forms. Escape and backdrop cannot dismiss it. */
export const AccountSaveRecovery = ({ onLeave }: { onLeave: () => void }) => {
  const status = useSyncExternalStore(subscribe, () =>
    retry === null ? "idle" : retrying ? "saving" : "failed"
  );
  const [leaving, setLeaving] = useState(false);
  return (
    <Modal
      isOpen={status !== "idle"}
      onClose={() => {}}
      closeOnEsc={false}
      closeOnOverlayClick={false}
    >
      <ModalOverlay />
      <ModalContent>
        <ModalHeader>Account not saved</ModalHeader>
        <ModalBody>
          <Text>Free storage space or allow this app to store data, then retry saving.</Text>
          <Text>Keep this window open. Locking, reloading or closing can lose this account.</Text>
          {leaving && <Text>Reload now and discard any account data that has not been saved?</Text>}
        </ModalBody>
        <ModalFooter gap="12px" flexWrap="wrap">
          <Button
            isDisabled={status === "saving"}
            onClick={() => (leaving ? onLeave() : setLeaving(true))}
          >
            {leaving ? "Reload without saving" : "Leave without saving"}
          </Button>
          <Button
            isLoading={status === "saving"}
            onClick={() => {
              setLeaving(false);
              retry?.();
            }}
          >
            Retry saving account
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};
