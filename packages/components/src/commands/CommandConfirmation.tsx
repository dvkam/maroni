import { useContext, useEffect, useRef } from "react";

import { useDynamicModalContext } from "../components/DynamicDisclosure";
import { AppThemeContext } from "../ui/appTheme";
import {
  Button,
  Flex,
  Heading,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
} from "../ui";

export type CommandConfirmationProps = {
  commandId: string;
  /** What the command will do, written by the command from its validated input. */
  summary: string;
  /** Called with the person's answer. Only the first call counts. */
  onAnswer: (confirmed: boolean) => void;
};

/**
 * Asks the person whether a command that a script on the page dispatched may run.
 *
 * Confirm takes only a trusted click: one the browser made from the person's own pointer or
 * keyboard. Whatever a script does to the button, `window.maroniApi.invoke`, `press` and
 * `pressKey` included, produces events the browser marks as untrusted, so an automation can
 * bring up this question but cannot answer yes to it. It can answer no, which runs nothing.
 *
 * The listener is a native one on purpose: it reads `isTrusted` from the browser's own event
 * object, which no script can create or change.
 */
export const CommandConfirmation = ({ commandId, summary, onAnswer }: CommandConfirmationProps) => {
  const { onClose } = useDynamicModalContext();
  const appTheme = useContext(AppThemeContext);
  const confirmRef = useRef<HTMLButtonElement>(null);
  // A script can bring the question up at any moment, also while the person is typing. With the
  // focus on Confirm, their next Enter or Space would be a trusted click on it. The question
  // therefore opens with the focus on Cancel, where that key press answers no.
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const button = confirmRef.current;
    const confirmByPerson = (event: MouseEvent) => {
      if (event.isTrusted) {
        onAnswer(true);
        onClose();
      }
    };
    button?.addEventListener("click", confirmByPerson);
    return () => button?.removeEventListener("click", confirmByPerson);
  }, [onAnswer, onClose]);

  // A question that leaves the screen unanswered is a no: the app closed it, or showed something
  // else in its place. StrictMode unmounts and mounts again at once in development; only an
  // unmount that lasts answers.
  const isMounted = useRef(false);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      queueMicrotask(() => {
        if (!isMounted.current) {
          onAnswer(false);
        }
      });
    };
  }, [onAnswer]);

  return (
    // Laid out as the apps' other confirmations: the text centred under the question, set apart
    // from it as far as the app sets a confirmation's description (the desktop's headers have no
    // space of their own below them).
    <ModalContent initialFocus={cancelRef}>
      <ModalHeader {...(appTheme === "desktop" ? { marginBottom: "10px" } : {})}>
        <Heading size="xl">Allow this request?</Heading>
        <ModalCloseButton />
      </ModalHeader>
      <ModalBody gap="12px" textAlign="center">
        <Text size="md">
          A script on this page asks the wallet to run <b>{commandId}</b>:
        </Text>
        <Text fontWeight="600" whiteSpace="pre-line" size="md">
          {summary}
        </Text>
        <Text size="sm">It runs only if you choose Confirm yourself.</Text>
      </ModalBody>
      <ModalFooter>
        <Flex gap="12px" width="full">
          <Button
            ref={cancelRef}
            flex="1"
            onClick={() => {
              onAnswer(false);
              onClose();
            }}
            variant="secondary"
          >
            Cancel
          </Button>
          <Button ref={confirmRef} flex="1" variant="primary">
            Confirm
          </Button>
        </Flex>
      </ModalFooter>
    </ModalContent>
  );
};
