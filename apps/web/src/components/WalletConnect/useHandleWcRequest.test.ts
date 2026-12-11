import { TezosOperationType } from "@ecadlabs/beacon-wallet";
import { estimate, makeAccountOperations, mockImplicitAccount } from "@maroni/core";
import { type MaroniStore, addTestAccount, makeStore, mockToast, walletKit } from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { MAINNET, mockImplicitAddress } from "@maroni/tezos";
import { type SessionTypes } from "@walletconnect/types";
import { getSdkError } from "@walletconnect/utils";
import { describe, expect, it } from "vitest";

import { getWalletConnectAlgo, useHandleWcRequest } from "./useHandleWcRequest";
import { act, dynamicModalContextMock, renderHook } from "../../testUtils";

vi.mock("@maroni/core", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/core")),
  estimate: vi.fn(),
}));

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  walletKit: {
    respondSessionRequest: vi.fn(),
    getPendingSessionRequests: vi.fn(() => []),
  },
}));

// The protocol's own error table, loaded with the file rather than inside a test.
vi.mock("@walletconnect/utils", async () => ({
  getSdkError: (await vi.importActual<{ getSdkError: typeof getSdkError }>("@walletconnect/utils"))
    .getSdkError,
}));

describe("getWalletConnectAlgo", () => {
  it("maps each Tezos implicit address prefix to its signing algorithm", () => {
    expect(getWalletConnectAlgo("tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb")).toBe("ed25519");
    expect(getWalletConnectAlgo("tz2BFTyPeYRzxd5aiBchbXN3WCZhx7BqbMBq")).toBe("secp256k1");
    expect(getWalletConnectAlgo("tz3WXYtyDUNL91qfiCJtVUX746QpNv5i5ve5")).toBe("p256");
    expect(getWalletConnectAlgo("tz4G8d812345678901234567890123456789")).toBe("bls");
    expect(getWalletConnectAlgo("tz5M24YCr6jPP3Uk5zkiPjtMkWC3tdok7YXg")).toBe("mldsa44");
  });
});

const TOPIC = "mockTopic";

const sessionAccount = mockImplicitAccount(1);
const otherAccount = mockImplicitAccount(2);

// A session the user approved for `sessionAccount` on mainnet.
const session = {
  topic: TOPIC,
  namespaces: {
    tezos: {
      accounts: [`tezos:mainnet:${sessionAccount.address.pkh}`],
      methods: ["tezos_getAccounts", "tezos_sign", "tezos_send"],
      events: [],
      chains: ["tezos:mainnet"],
    },
  },
  peer: {
    metadata: {
      name: "mockDappName",
      description: "",
      url: "https://claimed.example",
      icons: [],
    },
  },
} as unknown as SessionTypes.Struct;

type WcRequestEvent = Parameters<ReturnType<typeof useHandleWcRequest>>[0];

const requestEvent = (
  method: "tezos_send" | "tezos_sign",
  account: string,
  validation: "VALID" | "UNKNOWN" = "VALID"
) =>
  ({
    id: 7,
    topic: TOPIC,
    params: {
      chainId: "tezos:mainnet",
      request: {
        method,
        params: {
          account,
          payload: "05010000000568656c6c6f",
          operations: [
            {
              kind: TezosOperationType.TRANSACTION,
              amount: "1",
              destination: mockImplicitAddress(3).pkh,
            },
          ],
        },
      },
    },
    verifyContext: {
      verified: { origin: "https://dapp.example", validation, verifyUrl: "" },
    },
  }) as unknown as WcRequestEvent;

describe("useHandleWcRequest", () => {
  let store: MaroniStore;

  beforeEach(() => {
    store = makeStore();
    addTestAccount(store, sessionAccount);
    addTestAccount(store, otherAccount);
  });

  const handle = async (event: WcRequestEvent) => {
    const {
      result: { current: handleRequest },
    } = renderHook(() => useHandleWcRequest(), { store });
    await act(async () => handleRequest(event, session));
  };

  describe.each(["tezos_send", "tezos_sign"] as const)("%s", method => {
    it("declines a request for an account outside the session", async () => {
      await handle(requestEvent(method, otherAccount.address.pkh));

      expect(walletKit.respondSessionRequest).toHaveBeenCalledTimes(1);
      const [{ topic, response }] = vi.mocked(walletKit.respondSessionRequest).mock.calls[0]!;
      expect(topic).toBe(TOPIC);
      expect(getSdkError("UNSUPPORTED_ACCOUNTS")).toEqual({
        code: 5103,
        message: "Unsupported accounts.",
      });
      expect(response).toMatchObject({ id: 7, error: getSdkError("UNSUPPORTED_ACCOUNTS") });
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          description: `mockDappName (dapp.example) asked to use ${otherAccount.label}, which you haven't connected to it. Maroni declined; nothing was signed.`,
          status: "warning",
        })
      );
      expect(dynamicModalContextMock.openWith).not.toHaveBeenCalled();
      expect(estimate).not.toHaveBeenCalled();
    });

    it("names the dApp alone when WalletConnect could not verify its origin", async () => {
      await handle(requestEvent(method, otherAccount.address.pkh, "UNKNOWN"));

      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({
          description: `mockDappName asked to use ${otherAccount.label}, which you haven't connected to it. Maroni declined; nothing was signed.`,
        })
      );
    });

    it("opens the sign page for the session's account", async () => {
      vi.mocked(estimate).mockResolvedValueOnce({
        ...makeAccountOperations(sessionAccount, sessionAccount, [
          { type: "tez", amount: "1", recipient: mockImplicitAddress(3) },
        ]),
        network: MAINNET,
        estimates: [executeParams()],
      });

      await handle(requestEvent(method, sessionAccount.address.pkh));

      expect(dynamicModalContextMock.openWith).toHaveBeenCalledTimes(1);
      expect(walletKit.respondSessionRequest).not.toHaveBeenCalled();
      expect(mockToast).not.toHaveBeenCalled();
    });
  });
});
