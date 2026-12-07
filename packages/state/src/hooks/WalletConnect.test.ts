import { CustomError } from "@maroni/utils";

import {
  WcScenarioType,
  useDisconnectWalletConnectPeer,
  useValidateWcRequest,
} from "./WalletConnect";
import { renderHook } from "../testUtils";
import { walletKit } from "../walletConnect";

vi.mock("../walletConnect", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("../walletConnect")),
  walletKit: {
    disconnectSession: vi.fn(),
    getPendingSessionProposals: vi.fn(),
    getPendingSessionRequests: vi.fn(),
  },
}));

vi.mock("./WalletConnect", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("./WalletConnect")),
  useToggleWcPeerListUpdated: vi.fn(),
}));

describe("useDisconnectWalletConnectPeer", () => {
  it("should call disconnectSession and togglePeerListUpdated", async () => {
    walletKit.disconnectSession = vi.fn().mockResolvedValue(undefined);

    const { result } = renderHook(() => useDisconnectWalletConnectPeer());
    await result.current({
      topic: "test",
      reason: {
        code: 123,
        message: "test error message",
      },
    });

    expect(walletKit.disconnectSession).toHaveBeenCalledWith({
      topic: "test",
      reason: {
        code: 123,
        message: "test error message",
      },
    });
  });
});

describe("useValidateWcRequest for proposals", () => {
  it("should return true if the proposal exists", () => {
    walletKit.getPendingSessionProposals = vi
      .fn()
      .mockReturnValue([{ id: 123, topic: "test", params: {}, verifyContext: {} }]);

    const { result } = renderHook(() => useValidateWcRequest());
    expect(
      result.current("session proposal", 123, WcScenarioType.APPROVE, vi.fn<() => void>())
    ).toBe(true);
  });

  it("should return false and call goBack if the proposal does not exist (REJECT)", () => {
    walletKit.getPendingSessionProposals = vi
      .fn()
      .mockReturnValue([{ id: 123, topic: "test", params: {}, verifyContext: {} }]);
    const { result } = renderHook(() => useValidateWcRequest());
    expect(
      result.current("session proposal", 999, WcScenarioType.REJECT, vi.fn<() => void>())
    ).toBe(false);
  });

  it("should throw an error if the proposal does not exist (APPROVE)", () => {
    walletKit.getPendingSessionProposals = vi
      .fn()
      .mockReturnValue([{ id: 123, topic: "test", params: {}, verifyContext: {} }]);
    const { result } = renderHook(() => useValidateWcRequest());
    expect(() =>
      result.current("session proposal", 999, WcScenarioType.APPROVE, vi.fn<() => void>())
    ).toThrow(CustomError);
  });
});

describe("useValidateWcRequest for requests", () => {
  it("should return true if the request exists", () => {
    walletKit.getPendingSessionRequests = vi
      .fn()
      .mockReturnValue([{ id: 456, topic: "test", params: {}, verifyContext: {} }]);

    const { result } = renderHook(() => useValidateWcRequest());
    expect(result.current("request", 456, WcScenarioType.APPROVE, vi.fn<() => void>())).toBe(true);
  });

  it("should return false and call goBack if the request does not exist (REJECT)", () => {
    walletKit.getPendingSessionRequests = vi.fn().mockReturnValue([]);

    const { result } = renderHook(() => useValidateWcRequest());
    expect(result.current("request", 999, WcScenarioType.REJECT, vi.fn<() => void>())).toBe(false);
  });

  it("should throw an error if the request does not exist (APPROVE)", () => {
    walletKit.getPendingSessionRequests = vi.fn().mockReturnValue([]);

    const { result } = renderHook(() => useValidateWcRequest());
    expect(() =>
      result.current("request", 999, WcScenarioType.APPROVE, vi.fn<() => void>())
    ).toThrow(CustomError);
  });
});
