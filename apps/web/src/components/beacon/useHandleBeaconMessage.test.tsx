import {
  BeaconMessageType,
  type BeaconRequestOutputMessage,
  NetworkType,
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
  makeStore,
  mockToast,
} from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { MAINNET, mockImplicitAddress } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { useHandleBeaconMessage } from "./useHandleBeaconMessage";
import { act, dynamicModalContextMock, renderHook, screen, waitFor } from "../../testUtils";
import { SingleSignPage } from "../SendFlow/common/RequestSignPage";
import { type SdkSignPageProps, type SignHeaderProps } from "../SendFlow/utils";

vi.mock("@maroni/core", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/core")),
  estimate: vi.fn(),
}));

vi.spyOn(WalletClient, "respond").mockResolvedValue(undefined);

const SENDER_ID = "mockSenderId";

const account = mockImplicitAccount(1);

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  addTestAccount(store, account);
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
            <SingleSignPage {...signProps} />,
            { onClose: expect.any(Function) }
          )
        );
        expect(screen.getByTestId("sign-page-header")).toHaveTextContent("Send request");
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
            <SingleSignPage {...signProps} />,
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

      act(() => screen.getByRole("button", { name: "Close" }).click());

      expect(WalletClient.respond).toHaveBeenCalledWith({
        errorType: "ABORTED_ERROR",
        id: "mockMessageId",
        type: "error",
      });
      expect(WalletClient.respond).toHaveBeenCalledTimes(1);
    });
  });
});
