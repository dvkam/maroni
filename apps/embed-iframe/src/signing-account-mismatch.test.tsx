import type * as MaroniCoreModule from "@maroni/core";
import {
  type EstimatedAccountOperations,
  NetworkMismatchError,
  executeOperations,
  mockSocialAccount,
} from "@maroni/core";
import { type UserData } from "@maroni/embed";
import type * as MaroniTezosModule from "@maroni/tezos";
import { MAINNET, SHADOWNET, getPublicKeyPairFromSk, parseImplicitPkh } from "@maroni/tezos";
import type { BatchWalletOperation } from "@taquito/taquito/dist/types/wallet/batch-operation";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { type PropsWithChildren } from "react";

import { OperationModalContent } from "./OperationModalContent";
import { SignPayloadModalContent } from "./SignPayloadModalContent";
import type * as UtilsModule from "./utils";
import { sendOperationErrorResponse, sendResponse, sendSignPayloadErrorResponse } from "./utils";

const SIGNER_SECRET_KEY =
  "edskRk1hRPhBCsGRDfqRBKDY5ecPKLfBhQDC4MvmWwa8i8dXUiGEyWJ7vUDjFo1k59PHfRrQKSEM9ieJNH3FbqrrDFg18ZZorh";
const OTHER_SECRET_KEY =
  "edskRicpWcBughiZrP7jDEXse7gMSwa1HG6CEEHZa9y6eBYfpoAii3BqFdemgfpehhbGjxgkPpECxqcCQReGNLsAsh46TwGDEA";
const MISMATCH_MESSAGE =
  "You're signed in with an account that doesn't own this wallet account. Nothing was signed. Sign in with the account you used when you added it.";

const mocks = vi.hoisted(() => ({
  userData: null as UserData | null,
  estimatedOperations: null as EstimatedAccountOperations | null,
  getCredentials: vi.fn(),
  Passthrough: ({ children }: PropsWithChildren) => <div>{children}</div>,
  Nothing: () => null,
}));

vi.mock("@maroni/components/ui", () => ({
  Accordion: mocks.Passthrough,
  AccordionButton: mocks.Passthrough,
  AccordionIcon: mocks.Nothing,
  AccordionItem: mocks.Passthrough,
  AccordionPanel: mocks.Passthrough,
  Box: mocks.Passthrough,
  Flex: mocks.Passthrough,
  Heading: mocks.Passthrough,
  Switch: mocks.Nothing,
  Text: mocks.Passthrough,
  VStack: mocks.Passthrough,
  WarningIcon: mocks.Nothing,
}));
vi.mock("./assets/icons/MaroniLogo", () => ({ MaroniLogoIcon: mocks.Nothing }));
vi.mock("./imported/JsValueWrap", () => ({ JsValueWrap: mocks.Nothing }));
vi.mock("./imported/style/useColor", () => ({ useColor: () => () => "" }));
vi.mock("./LoginButtonComponent", () => ({
  LoginButtonComponent: ({ onClick, prefix }: { onClick: () => void; prefix?: string }) => (
    <button onClick={onClick}>{prefix}</button>
  ),
}));
vi.mock("./ClientsPermissions", () => ({ getDAppByOrigin: () => "Test dApp" }));
vi.mock("./EmbedAppContext", () => ({
  useEmbedApp: () => ({
    getNetwork: () => "ghostnet",
    getUserData: () => mocks.userData,
    getDAppOrigin: () => "https://dapp.example",
  }),
}));
vi.mock("./OperationModalContext", () => ({
  useOperationModalContext: () => ({
    onClose: vi.fn(),
    setIsLoading: vi.fn(),
    estimatedOperations: mocks.estimatedOperations,
  }),
}));
vi.mock("./SignPayloadModalContext", () => ({
  useSignPayloadModalContext: () => ({
    onClose: vi.fn(),
    setIsLoading: vi.fn(),
    signingType: "raw",
    payload: "05010000000474657374",
  }),
}));
vi.mock("./utils", async importOriginal => ({
  ...(await importOriginal<typeof UtilsModule>()),
  sendResponse: vi.fn(),
  sendOperationErrorResponse: vi.fn(),
  sendSignPayloadErrorResponse: vi.fn(),
}));
vi.mock("@maroni/social-auth", () => ({
  forIDP: () => ({ getCredentials: mocks.getCredentials }),
}));
vi.mock("@maroni/core", async importOriginal => ({
  ...(await importOriginal<typeof MaroniCoreModule>()),
  executeOperations: vi.fn(),
}));
// The real makeToolkit: it is what refuses the wrong sign-in, before any network request.
vi.mock("@maroni/tezos", async importOriginal => importOriginal<typeof MaroniTezosModule>());

beforeEach(async () => {
  const { pk, pkh } = await getPublicKeyPairFromSk(SIGNER_SECRET_KEY);
  const signer = { ...mockSocialAccount(0), address: parseImplicitPkh(pkh) };
  mocks.userData = { pk, pkh, id: "id", typeOfLogin: "google" };
  mocks.estimatedOperations = {
    type: "implicit",
    sender: signer,
    signer,
    operations: [{ type: "tez", amount: "1", recipient: mockSocialAccount(1).address }],
    network: SHADOWNET,
    estimates: [{ fee: 400, gasLimit: 1500, storageLimit: 0 }],
  };
  mocks.getCredentials.mockResolvedValue({
    secretKey: OTHER_SECRET_KEY,
    name: "Name",
    id: "id",
    email: "email@example.com",
  });
});

test("does not execute an operation when the user signs in with a different account", async () => {
  const view = render(<OperationModalContent />);

  fireEvent.click(view.getByRole("button", { name: "Confirm with" }));

  await waitFor(() =>
    expect(vi.mocked(sendOperationErrorResponse)).toHaveBeenCalledWith(MISMATCH_MESSAGE)
  );
  expect(vi.mocked(executeOperations)).not.toHaveBeenCalled();
  expect(vi.mocked(sendResponse)).not.toHaveBeenCalled();
});

describe("an operation prepared on Mainnet while the dApp has since configured the testnet", () => {
  beforeEach(() => {
    const prepared = mocks.estimatedOperations;
    if (prepared) {
      mocks.estimatedOperations = { ...prepared, network: MAINNET };
    }
    mocks.getCredentials.mockResolvedValue({
      secretKey: SIGNER_SECRET_KEY,
      name: "Name",
      id: "id",
      email: "email@example.com",
    });
  });

  test("is signed on Mainnet", async () => {
    vi.mocked(executeOperations).mockResolvedValue(
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion, typescript/no-unsafe-class-instance-assignment -- the flow reads only the hash of the sent operation
      { opHash: "ophash" } as BatchWalletOperation
    );
    const view = render(<OperationModalContent />);

    fireEvent.click(view.getByRole("button", { name: "Confirm with" }));

    await waitFor(() =>
      expect(vi.mocked(sendResponse)).toHaveBeenCalledWith({
        type: "operation_response",
        opHash: "ophash",
      })
    );
    const toolkit = vi.mocked(executeOperations).mock.calls[0]?.[1];
    expect(toolkit?.rpc.getRpcUrl()).toBe(MAINNET.rpcUrl);
  });

  test("is refused with a message that asks the dApp to send it again", async () => {
    vi.mocked(executeOperations).mockRejectedValue(
      new NetworkMismatchError("mainnet", "shadownet")
    );
    const view = render(<OperationModalContent />);

    fireEvent.click(view.getByRole("button", { name: "Confirm with" }));

    await waitFor(() =>
      expect(vi.mocked(sendOperationErrorResponse)).toHaveBeenCalledWith(
        "This was prepared on mainnet, but it is being sent on shadownet. Nothing was sent. Ask Test dApp to send it again."
      )
    );
    expect(vi.mocked(sendResponse)).not.toHaveBeenCalled();
  });
});

test("does not sign a payload when the user signs in with a different account", async () => {
  const view = render(<SignPayloadModalContent />);

  fireEvent.click(view.getByRole("button", { name: "Sign with" }));

  await waitFor(() =>
    expect(vi.mocked(sendSignPayloadErrorResponse)).toHaveBeenCalledWith(MISMATCH_MESSAGE)
  );
  expect(vi.mocked(sendResponse)).not.toHaveBeenCalled();
});
