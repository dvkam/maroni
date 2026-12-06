import { mockToast } from "@umami/state";
import {
  defaultDerivationPathTemplate,
  getLedgerPublicKeyPair,
  mockImplicitAddress,
} from "@umami/tezos";

import { RestoreLedger } from "./RestoreLedger";
import { act, render, screen, userEvent } from "../../../mocks/testUtils";

const closeModalMock = vi.fn(() => {});

vi.mock("@umami/tezos", async () => ({
  ...await vi.importActual<typeof import("@umami/tezos")>("@umami/tezos"),
  getLedgerPublicKeyPair: vi.fn(),
}));

const getPkMock = vi.mocked(getLedgerPublicKeyPair);

const fixture = () => {
  const account = {
    type: "ledger" as const,
    derivationPath: defaultDerivationPathTemplate,
    label: "Any Account",
  };
  return <RestoreLedger account={account} closeModal={closeModalMock} />;
};

describe("<RestoreLedger />", () => {
  test("success", async () => {
    const user = userEvent.setup();
    getPkMock.mockResolvedValue({ pk: "test", pkh: mockImplicitAddress(0).pkh });
    render(fixture());

    const confirmBtn = screen.getByRole("button", {
      name: "Export Public Key",
    });
    await act(() => user.click(confirmBtn));

    expect(mockToast).toHaveBeenCalledWith({
      description: "Account successfully created!",
      status: "success",
    });
    expect(closeModalMock).toHaveBeenCalledTimes(1);
    expect(getPkMock).toHaveBeenCalledTimes(1);
  });

  test("aborted by user", async () => {
    const user = userEvent.setup();
    getPkMock.mockRejectedValue(new Error());
    render(fixture());

    const confirmBtn = screen.getByRole("button", {
      name: "Export Public Key",
    });
    await act(() => user.click(confirmBtn));

    expect(mockToast).toHaveBeenCalledWith({
      description: "Ledger error. Error",
      status: "error",
      isClosable: true,
    });
    expect(confirmBtn).toBeEnabled();
  });
});
