import { Modal } from "@maroni/components/ui";
import { type QueryClient } from "@tanstack/react-query";
import {
  estimate,
  makeAccountOperations,
  mockImplicitAccount,
  mockMnemonicAccount,
  mockMultisigAccount,
} from "@maroni/core";
import {
  type MaroniStore,
  addTestAccounts,
  makeQueryClient,
  makeStore,
  mockToast,
  setBakersData,
} from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { MAINNET, mockImplicitAddress } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { FormPage, type FormValues } from "./FormPage";
import { SignPage } from "./SignPage";
import {
  act,
  dynamicModalContextMock,
  render,
  screen,
  userEvent,
  waitFor,
} from "../../../mocks/testUtils";
import { type FormPagePropsWithSender } from "../utils";

const fixture = (props: FormPagePropsWithSender<FormValues>) => (
  <Modal isOpen={true} onClose={() => {}}>
    <FormPage {...props} />
  </Modal>
);

let store: MaroniStore;
let queryClient: QueryClient;

beforeEach(() => {
  store = makeStore();
  queryClient = makeQueryClient();
});

vi.mock("@maroni/core", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/core")),
  estimate: vi.fn(),
}));

describe("<Form />", () => {
  describe("default values", () => {
    it("renders a form with a prefilled sender", () => {
      render(fixture({ sender: mockImplicitAccount(0) }), { store });

      expect(screen.getAllByTestId("address-tile")[0]).toHaveTextContent(
        mockImplicitAccount(0).address.pkh
      );
    });

    it("shows address tile for baker", () => {
      const sender = mockImplicitAccount(0);
      const baker = mockImplicitAccount(1);
      setBakersData(queryClient, MAINNET, [
        { address: baker.address.pkh, name: "baker1", stakingBalance: 1 },
      ]);

      render(
        fixture({
          sender: sender,
          form: {
            sender: sender.address.pkh,
            baker: baker.address.pkh,
          },
        }),
        { store, queryClient }
      );

      expect(screen.getAllByTestId("address-tile")[1]).toHaveTextContent("baker1");
    });
  });

  describe("single transaction", () => {
    beforeEach(() => {
      addTestAccounts(store, [mockMnemonicAccount(0), mockMultisigAccount(0)], queryClient);
    });

    it("shows a toast if estimation fails", async () => {
      const user = userEvent.setup();
      render(
        fixture({
          sender: mockImplicitAccount(0),
          form: {
            sender: mockImplicitAccount(0).address.pkh,
            baker: mockImplicitAccount(1).address.pkh,
          },
        }),
        { store }
      );

      const estimateMock = vi.mocked(estimate);
      estimateMock.mockRejectedValue(new CustomError("Some error occurred"));

      const submitButton = screen.getByText("Preview");
      await waitFor(() => expect(submitButton).toBeEnabled());
      await act(() => user.click(submitButton));

      expect(estimateMock).toHaveBeenCalledTimes(1);
      expect(mockToast).toHaveBeenCalledWith({
        description: "Some error occurred",
        status: "error",
        isClosable: true,
      });
    });

    it("opens a sign page if estimation succeeds", async () => {
      const user = userEvent.setup();
      const sender = mockImplicitAccount(0);
      render(
        fixture({
          sender: sender,
          form: {
            sender: sender.address.pkh,
            baker: mockImplicitAddress(2).pkh,
          },
        }),
        { store }
      );
      const submitButton = screen.getByText("Preview");
      await waitFor(() => expect(submitButton).toBeEnabled());

      const operations = {
        ...makeAccountOperations(sender, sender, [
          {
            type: "undelegation",
            sender: sender.address,
          },
        ]),
        network: MAINNET,
        estimates: [executeParams()],
      };

      vi.mocked(estimate).mockResolvedValueOnce(operations);

      await act(() => user.click(submitButton));

      expect(dynamicModalContextMock.openWith).toHaveBeenCalledWith(
        <SignPage
          data={undefined}
          goBack={expect.any(Function)}
          mode="single"
          operations={operations}
        />
      );
      expect(mockToast).not.toHaveBeenCalled();
    });
  });
});
