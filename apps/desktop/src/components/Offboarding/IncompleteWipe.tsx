import {
  Box,
  Button,
  Heading,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Text,
} from "@maroni/components/ui";
import { useEffect, useRef, useState } from "react";

import { wipeMainProcessData } from "./offboard";
import { WarningIcon } from "../../assets/icons";
import colors from "../../style/colors";

export const INCOMPLETE_TITLE = "Some data may remain on this computer";
export const INCOMPLETE_TEXT =
  "Your wallet has been removed from Maroni, but Maroni could not delete all of its files. Some of your data may remain on this computer.";
export const FAILED_AGAIN_TEXT = "Maroni tried again and still could not delete all of its files.";

/**
 * What the off-boarding dialog shows when the main process could not clear everything. The page's
 * own storage is already cleared and the persistor paused, so the app behind the dialog must not
 * be used: the dialog has no close button and its frame ignores Escape and clicks outside. Try
 * again asks the main process once more and, when everything went, finishes; Continue finishes
 * as things are. `onFinish` leads to the page's reload.
 */
export const IncompleteWipe = ({ onFinish }: { onFinish: () => void }) => {
  const [isRetrying, setIsRetrying] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const [hasFailedAgain, setHasFailedAgain] = useState(false);
  // The form that had the focus is gone, and a button loses it while it is disabled: the focus
  // goes, and after a failed retry returns, to the action that may still help.
  const tryAgainRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!isRetrying) {
      tryAgainRef.current?.focus();
    }
  }, [isRetrying]);

  const finish = () => {
    setIsFinished(true);
    onFinish();
  };

  const tryAgain = async () => {
    setIsRetrying(true);
    if (await wipeMainProcessData()) {
      finish();
      return;
    }
    setIsRetrying(false);
    setHasFailedAgain(true);
  };

  return (
    <>
      <ModalHeader marginBottom="10px" textAlign="center">
        <Box>
          <WarningIcon width="40px" height="40px" marginBottom="20px" />
          <Heading>{INCOMPLETE_TITLE}</Heading>
        </Box>
      </ModalHeader>
      <ModalBody>
        <Text color={colors.gray[400]} textAlign="center" size="sm">
          {INCOMPLETE_TEXT}
        </Text>
        {/* Said in place, once, however often Try again fails: no toasts pile up. */}
        <Text
          marginTop={hasFailedAgain ? "12px" : "0"}
          color={colors.orange}
          textAlign="center"
          aria-live="polite"
          role="status"
          size="sm"
        >
          {hasFailedAgain ? FAILED_AGAIN_TEXT : ""}
        </Text>
      </ModalBody>
      <ModalFooter gap="12px">
        <Button
          ref={tryAgainRef}
          width="100%"
          isDisabled={isFinished}
          isLoading={isRetrying}
          onClick={() => void tryAgain()}
          size="lg"
        >
          Try again
        </Button>
        <Button
          width="100%"
          isDisabled={isRetrying || isFinished}
          onClick={finish}
          size="lg"
          variant="tertiary"
        >
          Continue
        </Button>
      </ModalFooter>
    </>
  );
};
