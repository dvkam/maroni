import { Center, Spinner } from "@maroni/components/ui";
import { type ComponentProps, Suspense, lazy } from "react";

import type { SignPayloadRequestModal as SignPayloadRequestModalType } from "./SignPayloadRequestModal";

// The modal decodes Micheline payloads with Taquito's local-forging and michel-codec, so it is only
// downloaded when a dApp actually asks for a signature.
const SignPayloadRequestModal = lazy(() =>
  import("./SignPayloadRequestModal").then(m => ({ default: m.SignPayloadRequestModal }))
);

export const LazySignPayloadRequestModal = (
  props: ComponentProps<typeof SignPayloadRequestModalType>
) => (
  <Suspense
    fallback={
      <Center padding="48px">
        <Spinner />
      </Center>
    }
  >
    <SignPayloadRequestModal {...props} />
  </Suspense>
);
