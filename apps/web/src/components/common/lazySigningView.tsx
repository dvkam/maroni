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
import { type ComponentType, Suspense, lazy, useState } from "react";
import { ErrorBoundary } from "react-error-boundary";

/**
 * A signing view that is only downloaded when a dApp asks for it, with a way to download it
 * again when that fails.
 *
 * @param load - imports the view.
 * @param title - names the request in the dialog shown when the download fails.
 * @returns the view to open, and `reload`, which makes later requests download it again.
 */
export const lazySigningView = <Props extends object>(
  load: () => Promise<ComponentType<Props>>,
  title: string
) => {
  const makeLazy = () => lazy(async () => ({ default: await load() }));

  // React.lazy keeps a failed import for good, so retrying needs a new lazy component. Later
  // requests use the latest one.
  let latest = makeLazy();
  const reload = () => {
    latest = makeLazy();
    return latest;
  };

  const LazySigningView = (props: Props) => {
    const [View, setView] = useState(() => latest);

    return (
      <ErrorBoundary
        fallbackRender={({ resetErrorBoundary }) => (
          <LoadFailed
            onRetry={() => {
              const reloaded = reload();
              setView(() => reloaded);
              resetErrorBoundary();
            }}
            title={title}
          />
        )}
        onError={error => {
          // Replace the cached React.lazy wrapper so closing the dialog without retrying
          // does not leave future signing requests stuck on this rejected import.
          reload();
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
          <View {...props} />
        </Suspense>
      </ErrorBoundary>
    );
  };

  return { LazySigningView, reload };
};

// Closing goes through the modal context, so the request's onClose still tells the dApp that the
// request was not signed.
const LoadFailed = ({ onRetry, title }: { onRetry: () => void; title: string }) => {
  const { onClose } = useDynamicModalContext();

  return (
    <ModalContent>
      <ModalHeader>
        <Heading size="xl">{title}</Heading>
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
