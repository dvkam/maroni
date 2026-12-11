import { lazySigningView } from "./lazySigningView";

// The modal decodes Micheline payloads with Taquito's local-forging and michel-codec, so it is only
// downloaded when a dApp actually asks for a signature.
const { LazySigningView, reload } = lazySigningView(
  async () => (await import("./SignPayloadRequestModal")).SignPayloadRequestModal,
  "Sign payload request"
);

export const LazySignPayloadRequestModal = LazySigningView;
export const reloadSignPayloadRequestModal = reload;
