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
// What leaving without saving does, as the failed save's caller said.
let leaveOutcome = "";
let pendingSaves = 0;
const notify = () => listeners.forEach(listener => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
let queue: Promise<void> = Promise.resolve();

/**
 * Keeps the original submission pending. A retry only saves its existing account. When
 * `mayRetry` says a retry cannot succeed, the error goes to the submission instead.
 * `leaveOutcome` tells the person what leaving without saving does in this case.
 */
export const retryAccountSave = async (
  save: () => Promise<void>,
  {
    mayRetry = () => true,
    leaveOutcome: outcome,
  }: { mayRetry?: () => boolean; leaveOutcome: string }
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
          leaveOutcome = outcome;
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
  const outcome = useSyncExternalStore(subscribe, () => leaveOutcome);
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
        <ModalBody gap="12px">
          <Text>
            Maroni could not save this account on this device, so it would be gone the next time you
            open Maroni. Try saving again. If it keeps failing, leave without saving and add the
            account again later.
          </Text>
          {leaving && <Text>{outcome}</Text>}
        </ModalBody>
        <ModalFooter gap="12px" flexWrap="wrap">
          <Button
            isDisabled={status === "saving"}
            onClick={() => (leaving ? onLeave() : setLeaving(true))}
            variant="tertiary"
          >
            {leaving ? "Reload without saving" : "Leave without saving"}
          </Button>
          <Button
            isLoading={status === "saving"}
            onClick={() => {
              setLeaving(false);
              retry?.();
            }}
            variant="primary"
          >
            Retry saving account
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};
