import { lazySigningView } from "../../common/lazySigningView";

// The page that signs a dApp's operation request, and the checks it runs before signing, are only
// downloaded when a dApp asks for an operation.
const { LazySigningView, reload } = lazySigningView(
  async () => (await import("./RequestSignPage")).SingleSignPage,
  "Operation request"
);

export const LazySingleSignPage = LazySigningView;
export const reloadSingleSignPage = reload;
