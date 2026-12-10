import { useAppForm } from "@maroni/components";
import { type QueryClient } from "@tanstack/react-query";
import {
  type MultisigAccount,
  mockImplicitAccount,
  mockMnemonicAccount,
  mockMultisigAccount,
} from "@maroni/core";
import {
  type MaroniStore,
  addTestAccount,
  makeQueryClient,
  makeStore,
  setMultisigsData,
} from "@maroni/state";
import { MAINNET, type RawPkh, mockImplicitAddress } from "@maroni/tezos";

import { OperationSignerSelector } from "./OperationSignerSelector";
import { render, screen } from "../../mocks/testUtils";

let store: MaroniStore;
let queryClient: QueryClient;

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
});

describe("OperationSignerSelector", () => {
  it("is hidden for implicit operations", () => {
    render(
      <OperationSignerSelector
        isLoading={false}
        operationType="implicit"
        reEstimate={vi.fn()}
        sender={mockImplicitAccount(0)}
      />,
      { store }
    );
    expect(screen.queryByTestId("signer-selector")).not.toBeInTheDocument();
  });

  describe("proposal operations", () => {
    it("allows only owned multisig signers to be chosen", () => {
      [mockMnemonicAccount(0), mockMnemonicAccount(1)].forEach(account =>
        addTestAccount(store, account)
      );
      const multisigAccount: MultisigAccount = {
        ...mockMultisigAccount(0),
        signers: [
          mockImplicitAccount(0).address,
          mockImplicitAccount(1).address,
          mockImplicitAccount(2).address,
        ],
      };
      setMultisigsData(queryClient, MAINNET, [multisigAccount]);

      const reEstimateSpy = vi.fn();

      const ProposalFixture = () => {
        const form = useAppForm({
          // it's assumed that we don't preselect an invalid signer
          defaultValues: { signer: mockImplicitAddress(0).pkh as RawPkh },
        });
        return (
          <form.AppForm>
            <OperationSignerSelector
              isLoading={false}
              operationType="proposal"
              reEstimate={reEstimateSpy}
              sender={multisigAccount}
            />
          </form.AppForm>
        );
      };

      render(<ProposalFixture />, { store, queryClient });

      // there is no input, just a select box
      expect(screen.getByTestId("signer-selector")).toBeInTheDocument();
      expect(screen.queryByLabelText("signer")).not.toBeInTheDocument();
      const realSignerValue = screen.getByTestId("real-address-input-signer");

      expect(realSignerValue).toHaveValue(mockImplicitAddress(0).pkh);

      // fireEvent.click(screen.getByTestId(/selected-address-tile-/));

      // expect(screen.getByTestId("suggestions-list")).toBeInTheDocument();

      // fireEvent.change(accountSelector, { target: { value: mockImplicitAddress(0).pkh } });
      // fireEvent.blur(accountSelector);
      // expect(reEstimateSpy).toHaveBeenCalledWith(mockImplicitAddress(0).pkh);
    });
  });
});
