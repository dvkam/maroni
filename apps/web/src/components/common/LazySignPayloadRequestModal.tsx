import {
  Button,
  Center,
  Heading,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Spinner,
  Text,
} from "@maroni/components/ui";
import { useDynamicModalContext } from "@maroni/components";
import { getLogger } from "@maroni/utils";
import { type ComponentProps, Suspense, lazy, useState } from "react";
import { ErrorBoundary } from "react-error-boundary";

import type { SignPayloadRequestModal as SignPayloadRequestModalType } from "./SignPayloadRequestModal";

// The modal decodes Micheline payloads with Taquito's local-forging and michel-codec, so it is only
// downloaded when a dApp actually asks for a signature.
const loadSignPayloadRequestModal = () =>
  lazy(() =>
    import("./SignPayloadRequestModal").then(m => ({ default: m.SignPayloadRequestModal }))
  );

// React.lazy keeps a failed import for good, so retrying needs a new lazy component. Later requests
// use the latest one.
let latestSignPayloadRequestModal = loadSignPayloadRequestModal();
export const reloadSignPayloadRequestModal = () => {
  latestSignPayloadRequestModal = loadSignPayloadRequestModal();
  return latestSignPayloadRequestModal;
};

export const LazySignPayloadRequestModal = (
  props: ComponentProps<typeof SignPayloadRequestModalType>
) => {
  const [SignPayloadRequestModal, setSignPayloadRequestModal] = useState(
    () => latestSignPayloadRequestModal
  );

  return (
    <ErrorBoundary
      fallbackRender={({ resetErrorBoundary }) => (
        <LoadFailed
          onRetry={() => {
            const reloaded = reloadSignPayloadRequestModal();
            setSignPayloadRequestModal(() => reloaded);
            resetErrorBoundary();
          }}
        />
      )}
      onError={error => {
        // Replace the cached React.lazy wrapper so closing the dialog without retrying
        // does not leave future signing requests stuck on this rejected import.
        reloadSignPayloadRequestModal();
        getLogger().error(error.message, { error });
      }}
    >
      <Suspense
        fallback={
          <Center padding="48px">
            <Spinner />
          </Center>
        }
      >
        <SignPayloadRequestModal {...props} />
      </Suspense>
    </ErrorBoundary>
  );
};

// Closing goes through the modal context, so the request's onClose still tells the dApp that the
// request was not signed.
const LoadFailed = ({ onRetry }: { onRetry: () => void }) => {
  const { onClose } = useDynamicModalContext();

  return (
    <ModalContent>
      <ModalHeader>
        <Heading size="xl">Sign payload request</Heading>
      </ModalHeader>
      <ModalBody>
        <Text textAlign="center" size="md">
          The signing view could not be loaded. Check your connection and try again.
        </Text>
      </ModalBody>
      <ModalFooter gap="12px">
        <Button width="full" onClick={onRetry} variant="primary">
          Try again
        </Button>
        <Button width="full" onClick={onClose} variant="secondary">
          Close
        </Button>
      </ModalFooter>
    </ModalContent>
  );
};
