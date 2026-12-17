import {
  BeaconMessageType,
  type BeaconRequestOutputMessage,
  NetworkType,
  type OperationRequestOutput,
  type PermissionInfo,
  type PermissionRequestOutput,
  PermissionScope,
  type SignPayloadRequestOutput,
  SigningType,
  TezosOperationType,
} from "@ecadlabs/beacon-wallet";
import {
  type EstimatedAccountOperations,
  estimate,
  makeAccountOperations,
  mockImplicitAccount,
} from "@maroni/core";
import {
  type MaroniStore,
  WalletClient,
  addTestAccount,
  beaconActions,
  makeStore,
  mockToast,
} from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { MAINNET, formatPkh, mockImplicitAddress } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { useHandleBeaconMessage } from "./useHandleBeaconMessage";
import { act, dynamicModalContextMock, renderHook, screen, waitFor } from "../../testUtils";
import { LazySingleSignPage } from "../SendFlow/common/LazySingleSignPage";
import { type SdkSignPageProps, type SignHeaderProps } from "../SendFlow/utils";
// The app downloads the signing views when a request opens one. Loaded with this file, they
// open without waiting for that, however slow the machine.
import "../common/SignPayloadRequestModal";
import "../SendFlow/common/RequestSignPage";

vi.mock("@maroni/core", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/core")),
  estimate: vi.fn(),
}));

vi.spyOn(WalletClient, "respond").mockResolvedValue(undefined);
vi.spyOn(WalletClient, "getPermissions").mockResolvedValue([]);

const SENDER_ID = "mockSenderId";

const account = mockImplicitAccount(1);

// What the Beacon SDK records when the user connects the dApp: by default `account` on mainnet,
// allowed to ask for operations and signatures.
const grant = (overrides: Partial<PermissionInfo> = {}) =>
  vi.mocked(WalletClient.getPermissions).mockResolvedValue([
    {
      accountIdentifier: "mockAccountIdentifier",
      senderId: SENDER_ID,
      appMetadata: { name: "mockDappName", senderId: SENDER_ID },
      website: "",
      address: account.address.pkh,
      network: { type: NetworkType.MAINNET },
      scopes: [PermissionScope.OPERATION_REQUEST, PermissionScope.SIGN],
      connectedAt: 0,
      ...overrides,
    },
  ]);

const operationRequest = (
  overrides: Partial<OperationRequestOutput> = {}
): OperationRequestOutput => ({
  type: BeaconMessageType.OperationRequest,
  operationDetails: [
    { kind: TezosOperationType.TRANSACTION, amount: "1", destination: mockImplicitAddress(2).pkh },
  ],
  senderId: SENDER_ID,
  id: "mockMessageId",
  version: "2",
  network: { type: NetworkType.MAINNET },
  appMetadata: { name: "mockDappName", senderId: SENDER_ID },
  sourceAddress: account.address.pkh,
  ...overrides,
});

const signRequest = (
  overrides: Partial<SignPayloadRequestOutput> = {}
): SignPayloadRequestOutput => ({
  type: BeaconMessageType.SignPayloadRequest,
  payload: "mockPayload",
  signingType: SigningType.RAW,
  senderId: SENDER_ID,
  id: "mockMessageId",
  version: "2",
  appMetadata: { name: "mockDappName", senderId: SENDER_ID },
  sourceAddress: account.address.pkh,
  ...overrides,
});

const expectDeclined = async (description: string) => {
  await waitFor(() =>
    expect(WalletClient.respond).toHaveBeenCalledWith({
      errorType: "NOT_GRANTED_ERROR",
      id: "mockMessageId",
      type: "error",
    })
  );
  expect(WalletClient.respond).toHaveBeenCalledTimes(1);
  expect(mockToast).toHaveBeenCalledWith(
    expect.objectContaining({ description, status: "warning" })
  );
  expect(mockToast).toHaveBeenCalledTimes(1);
  expect(dynamicModalContextMock.openWith).not.toHaveBeenCalled();
  expect(estimate).not.toHaveBeenCalled();
};

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  addTestAccount(store, account);
  grant();
});

describe("<useHandleBeaconMessage />", () => {
  describe("permission request", () => {
    it("opens a PermissionRequestModal", async () => {
      const message: PermissionRequestOutput = {
        appMetadata: { name: "mockDappName", senderId: SENDER_ID },
        id: "mockMessageId",
        network: { type: NetworkType.MAINNET },
        scopes: [PermissionScope.SIGN],
        senderId: SENDER_ID,
        type: BeaconMessageType.PermissionRequest,
        version: "2",
      };

      const {
        result: { current: handleMessage },
      } = renderHook(() => useHandleBeaconMessage(), { store });

      act(() => void handleMessage(message));

      await screen.findByText("Permission request");
    });

    it("sends an error response to the dapp on close", async () => {
      const message: PermissionRequestOutput = {
        appMetadata: { name: "mockDappName", senderId: SENDER_ID },
        id: "mockMessageId",
        network: { type: NetworkType.MAINNET },
        scopes: [PermissionScope.SIGN],
        senderId: SENDER_ID,
        type: BeaconMessageType.PermissionRequest,
        version: "2",
      };

      const {
        result: { current: handleMessage },
      } = renderHook(() => useHandleBeaconMessage(), { store });

      act(() => void handleMessage(message));

      await screen.findByText("Permission request");

      act(() => screen.getByRole("button", { name: "Close" }).click());

      expect(WalletClient.respond).toHaveBeenCalledWith({
        errorType: "NOT_GRANTED_ERROR",
        id: "mockMessageId",
        type: "error",
      });
      expect(WalletClient.respond).toHaveBeenCalledTimes(1);
    });
  });

  describe("sign payload request", () => {
    it("opens a SignPayloadRequestModal", async () => {
      const message: SignPayloadRequestOutput = {
        payload: "mockPayload",
        sourceAddress: account.address.pkh,
        appMetadata: { name: "mockDappName", senderId: SENDER_ID },
        id: "mockMessageId",
        signingType: SigningType.RAW,
        senderId: SENDER_ID,
        type: BeaconMessageType.SignPayloadRequest,
        version: "2",
      };

      const {
        result: { current: handleMessage },
      } = renderHook(() => useHandleBeaconMessage(), { store });

      act(() => void handleMessage(message));

      expect(await screen.findByTestId("sign-page-header")).toHaveTextContent(
        "Sign payload request"
      );
      expect(screen.getByTestId("app-name")).toHaveTextContent("mockDappName");
    });

    it("sends an error response to the dapp on close", async () => {
      const message: SignPayloadRequestOutput = {
        payload: "mockPayload",
        sourceAddress: account.address.pkh,
        appMetadata: { name: "mockDappName", senderId: SENDER_ID },
        id: "mockMessageId",
        signingType: SigningType.RAW,
        senderId: SENDER_ID,
        type: BeaconMessageType.SignPayloadRequest,
        version: "2",
      };

      const {
        result: { current: handleMessage },
      } = renderHook(() => useHandleBeaconMessage(), { store });

      act(() => void handleMessage(message));

      expect(await screen.findByTestId("sign-page-header")).toHaveTextContent(
        "Sign payload request"
      );
      expect(screen.getByTestId("app-name")).toHaveTextContent("mockDappName");

      act(() => screen.getByRole("button", { name: "Close" }).click());

      expect(WalletClient.respond).toHaveBeenCalledWith({
        errorType: "ABORTED_ERROR",
        id: "mockMessageId",
        type: "error",
      });
      expect(WalletClient.respond).toHaveBeenCalledTimes(1);
    });
  });

  it("rejects unsupported Beacon V3 requests without opening a modal", async () => {
    const beaconId = vi.spyOn(WalletClient, "beaconId", "get").mockResolvedValue("01".repeat(32));
    vi.mocked(WalletClient.respond).mockResolvedValueOnce(undefined);
    const message = {
      id: "mockMessageId",
      version: "3",
      senderId: "mockSenderId",
      message: { type: BeaconMessageType.BlockchainRequest },
    };
    const {
      result: { current: handleMessage },
    } = renderHook(() => useHandleBeaconMessage(), { store });

    try {
      await act(async () => handleMessage(message));
    } finally {
      beaconId.mockRestore();
    }

    expect(WalletClient.respond).toHaveBeenCalledWith({
      id: message.id,
      version: "3",
      senderId: "3fzNxvJxc7ser",
      message: { type: BeaconMessageType.Error, errorType: "UNKNOWN_ERROR" },
    });
    expect(dynamicModalContextMock.openWith).not.toHaveBeenCalled();
  });

  it("displays an error on an unknown Beacon request", async () => {
    const message = {
      type: BeaconMessageType.BlockchainRequest,
      id: "mockMessageId",
    } as unknown as BeaconRequestOutputMessage;

    const {
      result: { current: handleMessage },
    } = renderHook(() => useHandleBeaconMessage(), { store });

    act(() => void handleMessage(message));

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith({
        description:
          "Error while processing Beacon request: Unknown Beacon message type: blockchain_request",
        status: "error",
        isClosable: true,
      })
    );
    expect(WalletClient.respond).toHaveBeenCalledWith({
      errorType: "UNKNOWN_ERROR",
      id: "mockMessageId",
      type: "error",
    });
    expect(WalletClient.respond).toHaveBeenCalledTimes(1);
    expect(dynamicModalContextMock.openWith).not.toHaveBeenCalled();
  });

  describe("operation request", () => {
    it("doesn't open a modal on an empty operation details", async () => {
      const message = {
        type: BeaconMessageType.OperationRequest,
        operationDetails: [],
        id: "mockMessageId",
        senderId: SENDER_ID,
        sourceAddress: account.address.pkh,
        network: { type: NetworkType.MAINNET },
      } as unknown as BeaconRequestOutputMessage;

      const {
        result: { current: handleMessage },
      } = renderHook(() => useHandleBeaconMessage(), { store });

      act(() => void handleMessage(message));

      await waitFor(() =>
        expect(mockToast).toHaveBeenCalledWith({
          description: "Error while processing Beacon request: Empty operation details!",
          status: "error",
          isClosable: true,
        })
      );
      expect(WalletClient.respond).toHaveBeenCalledWith({
        errorType: "UNKNOWN_ERROR",
        id: "mockMessageId",
        type: "error",
      });
      expect(WalletClient.respond).toHaveBeenCalledTimes(1);
      expect(dynamicModalContextMock.openWith).not.toHaveBeenCalled();
    });

    it("doesn't open a modal on an unknown operation type", async () => {
      const message = {
        type: BeaconMessageType.OperationRequest,
        operationDetails: [{ kind: TezosOperationType.ACTIVATE_ACCOUNT }],
        id: "mockMessageId",
        senderId: SENDER_ID,
        sourceAddress: account.address.pkh,
        network: { type: NetworkType.MAINNET },
      } as unknown as BeaconRequestOutputMessage;

      const {
        result: { current: handleMessage },
      } = renderHook(() => useHandleBeaconMessage(), { store });

      act(() => void handleMessage(message));

      await waitFor(() =>
        expect(mockToast).toHaveBeenCalledWith({
          description:
            "Error while processing Beacon request: Unsupported operation kind: activate_account",
          status: "error",
          isClosable: true,
        })
      );
      expect(WalletClient.respond).toHaveBeenCalledWith({
        errorType: "UNKNOWN_ERROR",
        id: "mockMessageId",
        type: "error",
      });
      expect(WalletClient.respond).toHaveBeenCalledTimes(1);
      expect(dynamicModalContextMock.openWith).not.toHaveBeenCalled();
    });

    it("doesn't open a modal when account is not owned", async () => {
      // A grant can outlive the account it names.
      grant({ address: mockImplicitAddress(3).pkh });
      const message: BeaconRequestOutputMessage = {
        type: BeaconMessageType.OperationRequest,
        operationDetails: [
          {
            kind: TezosOperationType.TRANSACTION,
            amount: "1",
            destination: mockImplicitAddress(2).pkh,
          },
        ],
        senderId: "mockSenderId",
        id: "mockMessageId",
        network: { type: NetworkType.MAINNET },
        appMetadata: { name: "mockDappName", senderId: "mockSenderId" },
        sourceAddress: mockImplicitAddress(3).pkh,
      };

      const {
        result: { current: handleMessage },
      } = renderHook(() => useHandleBeaconMessage(), { store });

      act(() => void handleMessage(message));

      await waitFor(() =>
        expect(mockToast).toHaveBeenCalledWith({
          description:
            "Error while processing Beacon request: Unknown account: tz1g7Vk9dxDALJUp4w1UTnC41ssvRa7Q4XyS",
          status: "error",
          isClosable: true,
        })
      );
      expect(WalletClient.respond).toHaveBeenCalledWith({
        errorType: "NO_PRIVATE_KEY_FOUND_ERROR",
        id: "mockMessageId",
        type: "error",
      });
      expect(WalletClient.respond).toHaveBeenCalledTimes(1);
      expect(dynamicModalContextMock.openWith).not.toHaveBeenCalled();
    });

    it("doesn't open a modal on an error while estimating the fee", async () => {
      vi.mocked(estimate).mockRejectedValueOnce(new CustomError("Something went very wrong!"));

      const message: BeaconRequestOutputMessage = {
        type: BeaconMessageType.OperationRequest,
        operationDetails: [
          {
            kind: TezosOperationType.TRANSACTION,
            amount: "1",
            destination: mockImplicitAddress(2).pkh,
          },
        ],
        senderId: "mockSenderId",
        id: "mockMessageId",
        network: { type: NetworkType.MAINNET },
        appMetadata: { name: "mockDappName", senderId: "mockSenderId" },
        sourceAddress: account.address.pkh,
      };

      const {
        result: { current: handleMessage },
      } = renderHook(() => useHandleBeaconMessage(), { store });

      act(() => void handleMessage(message));

      await waitFor(() =>
        expect(mockToast).toHaveBeenCalledWith({
          description: "Error while processing Beacon request: Something went very wrong!",
          status: "error",
          isClosable: true,
        })
      );
      expect(dynamicModalContextMock.openWith).not.toHaveBeenCalled();
    });

    it("doesn't open a modal when the network is unknown", async () => {
      // A grant can outlive the network it names.
      grant({ network: { type: "Whatever" as NetworkType } });
      const message: BeaconRequestOutputMessage = {
        type: BeaconMessageType.OperationRequest,
        operationDetails: [],
        senderId: "mockSenderId",
        id: "mockMessageId",
        network: { type: "Whatever" as NetworkType },
        appMetadata: { name: "mockDappName", senderId: "mockSenderId" },
        sourceAddress: account.address.pkh,
      };

      const {
        result: { current: handleMessage },
      } = renderHook(() => useHandleBeaconMessage(), { store });

      act(() => void handleMessage(message));

      await waitFor(() => {
        expect(mockToast).toHaveBeenCalledWith({
          description:
            'Error while processing Beacon request: Got Beacon request from an unknown network: {"type":"Whatever"}. Please add it to the networks list and retry.',
          status: "error",
          isClosable: true,
        });
      });
      expect(WalletClient.respond).toHaveBeenCalledWith({
        errorType: "NETWORK_NOT_SUPPORTED",
        id: "mockMessageId",
        type: "error",
      });
      expect(WalletClient.respond).toHaveBeenCalledTimes(1);
      expect(dynamicModalContextMock.openWith).not.toHaveBeenCalled();
    });

    describe("single operation", () => {
      it("opens a modal with the SingleSignPage for 1 operation", async () => {
        vi.mocked(estimate).mockResolvedValueOnce({
          ...makeAccountOperations(account, account, [
            { type: "tez", amount: "1", recipient: mockImplicitAddress(2) },
          ]),
          network: MAINNET,
          estimates: [executeParams()],
        });

        const message: BeaconRequestOutputMessage = {
          type: BeaconMessageType.OperationRequest,
          operationDetails: [
            {
              kind: TezosOperationType.TRANSACTION,
              amount: "1",
              destination: mockImplicitAddress(2).pkh,
            },
          ],
          senderId: "mockSenderId",
          id: "mockMessageId",
          network: { type: NetworkType.MAINNET },
          appMetadata: { name: "mockDappName", senderId: "mockSenderId" },
          sourceAddress: account.address.pkh,
        };
        const operation: EstimatedAccountOperations = {
          ...makeAccountOperations(account, account, [
            { type: "tez", amount: "1", recipient: mockImplicitAddress(2) },
          ]),
          network: MAINNET,
          estimates: [executeParams()],
        };
        const headerProps: SignHeaderProps = {
          network: MAINNET,
          appName: message.appMetadata.name,
          appIcon: message.appMetadata.icon,
          requestId: { sdkType: "beacon", id: message.id },
        };
        const signProps: SdkSignPageProps = {
          headerProps: headerProps,
          operation: operation,
        };

        const {
          result: { current: handleMessage },
        } = renderHook(() => useHandleBeaconMessage(), { store });

        act(() => void handleMessage(message));

        await waitFor(() =>
          expect(dynamicModalContextMock.openWith).toHaveBeenCalledWith(
            <LazySingleSignPage {...signProps} />,
            { onClose: expect.any(Function) }
          )
        );
        // The page is downloaded when a dApp asks for an operation.
        expect(await screen.findByTestId("sign-page-header")).toHaveTextContent("Send request");
        expect(screen.getByTestId("app-name")).toHaveTextContent("mockDappName");
        expect(screen.queryByTestId("hints-accordion")).not.toBeInTheDocument();

        expect(mockToast).not.toHaveBeenCalled();
      });

      it("sends an error response to the dapp on close", async () => {
        vi.mocked(estimate).mockResolvedValueOnce({
          ...makeAccountOperations(account, account, [
            { type: "tez", amount: "1", recipient: mockImplicitAddress(2) },
          ]),
          network: MAINNET,
          estimates: [executeParams()],
        });

        const message: BeaconRequestOutputMessage = {
          type: BeaconMessageType.OperationRequest,
          operationDetails: [
            {
              kind: TezosOperationType.TRANSACTION,
              amount: "1",
              destination: mockImplicitAddress(2).pkh,
            },
          ],
          senderId: "mockSenderId",
          id: "mockMessageId",
          network: { type: NetworkType.MAINNET },
          appMetadata: { name: "mockDappName", senderId: "mockSenderId" },
          sourceAddress: account.address.pkh,
        };

        const {
          result: { current: handleMessage },
        } = renderHook(() => useHandleBeaconMessage(), { store });

        act(() => void handleMessage(message));

        await waitFor(() => expect(dynamicModalContextMock.openWith).toHaveBeenCalledTimes(1));

        act(() => screen.getByRole("button", { name: "Close" }).click());

        expect(WalletClient.respond).toHaveBeenCalledWith({
          errorType: "ABORTED_ERROR",
          id: "mockMessageId",
          type: "error",
        });
        expect(WalletClient.respond).toHaveBeenCalledTimes(1);
      });
    });

    describe("batch operation", () => {
      it("opens a modal  for multiple operations", async () => {
        vi.mocked(estimate).mockResolvedValueOnce({
          ...makeAccountOperations(account, account, [
            { type: "tez", amount: "1", recipient: mockImplicitAddress(2) },
            { type: "tez", amount: "1", recipient: mockImplicitAddress(2) },
          ]),
          network: MAINNET,
          estimates: [executeParams()],
        });

        const message: BeaconRequestOutputMessage = {
          type: BeaconMessageType.OperationRequest,
          operationDetails: [
            {
              kind: TezosOperationType.TRANSACTION,
              amount: "1",
              destination: mockImplicitAddress(2).pkh,
            },
            {
              kind: TezosOperationType.TRANSACTION,
              amount: "1",
              destination: mockImplicitAddress(2).pkh,
            },
          ],
          senderId: "mockSenderId",
          id: "mockMessageId",
          network: { type: NetworkType.MAINNET },
          appMetadata: { name: "mockDappName", senderId: "mockSenderId" },
          sourceAddress: account.address.pkh,
        };
        const estimatedOperations: EstimatedAccountOperations = {
          ...makeAccountOperations(account, account, [
            { type: "tez", amount: "1", recipient: mockImplicitAddress(2) },
            { type: "tez", amount: "1", recipient: mockImplicitAddress(2) },
          ]),
          network: MAINNET,
          estimates: [executeParams()],
        };
        const headerProps: SignHeaderProps = {
          network: MAINNET,
          appName: message.appMetadata.name,
          appIcon: message.appMetadata.icon,
          requestId: { sdkType: "beacon", id: message.id },
        };
        const signProps: SdkSignPageProps = {
          headerProps: headerProps,
          operation: estimatedOperations,
        };

        const {
          result: { current: handleMessage },
        } = renderHook(() => useHandleBeaconMessage(), { store });

        act(() => void handleMessage(message));

        await waitFor(() =>
          expect(dynamicModalContextMock.openWith).toHaveBeenCalledWith(
            <LazySingleSignPage {...signProps} />,
            { onClose: expect.any(Function) }
          )
        );
        expect(mockToast).not.toHaveBeenCalled();
      });
    });

    it("sends an error response to the dapp on close", async () => {
      vi.mocked(estimate).mockResolvedValueOnce({
        ...makeAccountOperations(account, account, [
          { type: "tez", amount: "1", recipient: mockImplicitAddress(2) },
        ]),
        network: MAINNET,
        estimates: [executeParams()],
      });

      const message: BeaconRequestOutputMessage = {
        type: BeaconMessageType.OperationRequest,
        operationDetails: [
          {
            kind: TezosOperationType.TRANSACTION,
            amount: "1",
            destination: mockImplicitAddress(2).pkh,
          },
        ],
        senderId: "mockSenderId",
        id: "mockMessageId",
        network: { type: NetworkType.MAINNET },
        appMetadata: { name: "mockDappName", senderId: "mockSenderId" },
        sourceAddress: account.address.pkh,
      };

      const {
        result: { current: handleMessage },
      } = renderHook(() => useHandleBeaconMessage(), { store });

      act(() => void handleMessage(message));

      await waitFor(() => expect(dynamicModalContextMock.openWith).toHaveBeenCalledTimes(1));
      const close = await screen.findByRole("button", { name: "Close" });

      act(() => close.click());

      expect(WalletClient.respond).toHaveBeenCalledWith({
        errorType: "ABORTED_ERROR",
        id: "mockMessageId",
        type: "error",
      });
      expect(WalletClient.respond).toHaveBeenCalledTimes(1);
    });
  });

  describe("requests the dApp was not granted", () => {
    const handle = (message: BeaconRequestOutputMessage) => {
      const {
        result: { current: handleMessage },
      } = renderHook(() => useHandleBeaconMessage(), { store });
      act(() => void handleMessage(message));
    };

    it("declines an operation request for another account of the wallet", async () => {
      const otherAccount = mockImplicitAccount(2);
      addTestAccount(store, otherAccount);

      handle(operationRequest({ sourceAddress: otherAccount.address.pkh }));

      await expectDeclined(
        `mockDappName asked to use ${otherAccount.label}, which you haven't connected to it. Maroni declined; nothing was signed.`
      );
    });

    it("declines an operation request for an account outside the wallet", async () => {
      const address = mockImplicitAddress(3).pkh;

      handle(operationRequest({ sourceAddress: address }));

      await expectDeclined(
        `mockDappName asked to use ${formatPkh(address)}, which you haven't connected to it. Maroni declined; nothing was signed.`
      );
    });

    it("declines an operation request on another network", async () => {
      handle(operationRequest({ network: { type: NetworkType.SHADOWNET } }));

      await expectDeclined(
        "mockDappName asked for shadownet, but you connected it on mainnet. Maroni declined; nothing was signed."
      );
    });

    it("declines an operation request when only signing was allowed", async () => {
      grant({ scopes: [PermissionScope.SIGN] });

      handle(operationRequest());

      await expectDeclined(
        "mockDappName asked you to approve an operation, which you didn't allow when connecting. Maroni declined; nothing was signed."
      );
    });

    it("declines a sign request when only operations were allowed", async () => {
      grant({ scopes: [PermissionScope.OPERATION_REQUEST] });

      handle(signRequest());

      await expectDeclined(
        "mockDappName asked you to sign a message, which you didn't allow when connecting. Maroni declined; nothing was signed."
      );
    });

    it("declines a sign request for another account", async () => {
      const otherAccount = mockImplicitAccount(2);
      addTestAccount(store, otherAccount);

      handle(signRequest({ sourceAddress: otherAccount.address.pkh }));

      await expectDeclined(
        `mockDappName asked to use ${otherAccount.label}, which you haven't connected to it. Maroni declined; nothing was signed.`
      );
    });

    it("only logs a request from a dApp that is not connected", async () => {
      vi.mocked(WalletClient.getPermissions).mockResolvedValue([]);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      handle(operationRequest());

      await waitFor(() =>
        expect(WalletClient.respond).toHaveBeenCalledWith({
          errorType: "NOT_GRANTED_ERROR",
          id: "mockMessageId",
          type: "error",
        })
      );
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
      expect(mockToast).not.toHaveBeenCalled();
      expect(dynamicModalContextMock.openWith).not.toHaveBeenCalled();
    });

    it("updates the notice instead of adding one when the dApp is declined again", async () => {
      const {
        result: { current: handleMessage },
      } = renderHook(() => useHandleBeaconMessage(), { store });

      act(
        () =>
          void handleMessage(
            signRequest({ id: "first", sourceAddress: mockImplicitAddress(3).pkh })
          )
      );
      await waitFor(() => expect(WalletClient.respond).toHaveBeenCalledTimes(1));
      act(
        () =>
          void handleMessage(
            signRequest({ id: "second", sourceAddress: mockImplicitAddress(3).pkh })
          )
      );
      await waitFor(() => expect(WalletClient.respond).toHaveBeenCalledTimes(2));

      expect(mockToast).toHaveBeenCalledTimes(1);
      const noticeId = vi.mocked(mockToast).mock.calls[0]?.[0].id;
      expect(mockToast.update).toHaveBeenCalledWith(
        noticeId,
        expect.objectContaining({
          description: `mockDappName asked to use ${formatPkh(mockImplicitAddress(3).pkh)}, which you haven't connected to it. Maroni declined; nothing was signed. Maroni declined 1 more request from this dApp in the last minute.`,
        })
      );
      expect(dynamicModalContextMock.openWith).not.toHaveBeenCalled();
    });

    it.each([{ scopes: undefined }, { scopes: [PermissionScope.SIGN] }])(
      "declines an unapproved fallback scope %j",
      async ({ scopes }) => {
        vi.mocked(WalletClient.getPermissions).mockResolvedValue([]);
        store.dispatch(
          beaconActions.addConnection({
            dAppId: SENDER_ID,
            accountPkh: account.address.pkh,
            networkType: NetworkType.MAINNET,
            ...(scopes === undefined ? {} : { scopes }),
          })
        );
        handle(operationRequest());
        await expectDeclined(
          "mockDappName asked you to approve an operation, which you didn't allow when connecting. Maroni declined; nothing was signed."
        );
      }
    );

    it("keeps a connection whose SDK grant is gone to what Maroni recorded for it", async () => {
      vi.mocked(WalletClient.getPermissions).mockResolvedValue([]);
      store.dispatch(
        beaconActions.addConnection({
          dAppId: SENDER_ID,
          accountPkh: account.address.pkh,
          networkType: NetworkType.MAINNET,
          scopes: [PermissionScope.OPERATION_REQUEST],
        })
      );
      vi.mocked(estimate).mockResolvedValueOnce({
        ...makeAccountOperations(account, account, [
          { type: "tez", amount: "1", recipient: mockImplicitAddress(2) },
        ]),
        network: MAINNET,
        estimates: [executeParams()],
      });

      handle(operationRequest());

      await waitFor(() => expect(dynamicModalContextMock.openWith).toHaveBeenCalledTimes(1));
      expect(mockToast).not.toHaveBeenCalled();
    });
  });
});
