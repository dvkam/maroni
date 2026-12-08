import { mockMnemonicAccount } from "@maroni/core";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  makeStore,
  useGetDecryptedMnemonic,
} from "@maroni/state";
import { mnemonic1 } from "@maroni/test-utils";

import { ImportantNoticeModal } from "./ImportantNoticeModal";
import { useHandleVerify } from "./useHandleVerify";
import { act, dynamicModalContextMock, renderHook } from "../../../testUtils";
import { SetupPassword } from "../SetupPassword";

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  useGetDecryptedMnemonic: vi.fn(),
}));

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
  addTestAccount(store, mockMnemonicAccount(0, { isVerified: false }));
});

describe("useHandleVerify", () => {
  it("should open SetupPassword modal if master password is not set", async () => {
    const { openWith } = dynamicModalContextMock;
    const { result } = renderHook(useHandleVerify, { store });

    await act(() => result.current());

    expect(openWith).toHaveBeenCalledWith(<SetupPassword mode="verification" />);
  });

  it("should open ImportantNoticeModal modal if master password is set", async () => {
    vi.mocked(useGetDecryptedMnemonic).mockReturnValue(() => Promise.resolve(mnemonic1));

    store.dispatch(accountsActions.setPassword("password"));

    const { openWith } = dynamicModalContextMock;
    const { result } = renderHook(useHandleVerify, { store });

    await act(() => result.current());

    expect(openWith).toHaveBeenCalledWith(<ImportantNoticeModal mnemonic={mnemonic1} />, {
      size: "xl",
    });
  });
});
