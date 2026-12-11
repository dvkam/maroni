import { type MaroniStore, makeStore, networksActions } from "@maroni/state";
import type * as MaroniTezosModule from "@maroni/tezos";
import { MAINNET, SHADOWNET, fetchChainId } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { UpsertNetworkModal } from "./UpsertNetworkModal";
import { act, fireEvent, render, screen, userEvent, waitFor } from "../../../mocks/testUtils";

vi.mock("@maroni/tezos", async importOriginal => ({
  ...(await importOriginal<typeof MaroniTezosModule>()),
  fetchChainId: vi.fn(),
}));

const customNetwork = { ...SHADOWNET, name: "custom" };

const CHAIN_CHANGED =
  "This RPC is on a different chain than before. Operations prepared on the old one won't be sent.";

const fillInCustomNetwork = async (user: ReturnType<typeof userEvent.setup>) => {
  await act(() => user.clear(screen.getByLabelText("Name")));
  await act(() => user.clear(screen.getByLabelText("RPC URL")));
  await act(() => user.clear(screen.getByLabelText("Tzkt API URL")));
  await act(() => user.clear(screen.getByLabelText("Tzkt Explorer URL")));
  await act(() => user.clear(screen.getByLabelText("Buy tez URL")));
  await act(() => user.type(screen.getByLabelText("Name"), customNetwork.name));
  await act(() => user.type(screen.getByLabelText("RPC URL"), customNetwork.rpcUrl));
  await act(() => user.type(screen.getByLabelText("Tzkt API URL"), customNetwork.tzktApiUrl));
  await act(() =>
    user.type(screen.getByLabelText("Tzkt Explorer URL"), customNetwork.tzktExplorerUrl!)
  );
  await act(() => user.type(screen.getByLabelText("Buy tez URL"), customNetwork.buyTezUrl!));

  await waitFor(() => {
    expect(screen.getByText("Add network")).toBeEnabled();
  });
};

let store: MaroniStore;
beforeEach(() => {
  store = makeStore();
  vi.mocked(fetchChainId).mockResolvedValue(SHADOWNET.chainId!);
});

describe("<UpsertNetworkModal />", () => {
  const updatedNetwork = {
    ...customNetwork,
    rpcUrl: "https://rpc.com",
    tzktApiUrl: "https://tzkt.com",
    tzktExplorerUrl: "https://explorer.com",
    buyTezUrl: "",
  };

  describe("edit mode", () => {
    beforeEach(() => {
      store.dispatch(networksActions.upsertNetwork(customNetwork));
    });

    it("doesn't render name field", async () => {
      render(<UpsertNetworkModal network={MAINNET} />, { store });

      await waitFor(() => expect(screen.queryByLabelText("Name")).not.toBeInTheDocument());
    });

    it("saves the updates", async () => {
      const user = userEvent.setup();
      render(<UpsertNetworkModal network={customNetwork} />, { store });

      await act(() => user.clear(screen.getByLabelText("RPC URL")));
      await act(() => user.clear(screen.getByLabelText("Tzkt API URL")));
      await act(() => user.clear(screen.getByLabelText("Tzkt Explorer URL")));
      await act(() => user.clear(screen.getByLabelText("Buy tez URL")));
      await act(() => user.type(screen.getByLabelText("RPC URL"), updatedNetwork.rpcUrl));
      await act(() => user.type(screen.getByLabelText("Tzkt API URL"), updatedNetwork.tzktApiUrl));
      await act(() =>
        user.type(screen.getByLabelText("Tzkt Explorer URL"), updatedNetwork.tzktExplorerUrl)
      );

      expect(screen.getByText("Save changes")).toBeEnabled();

      await act(() => user.click(screen.getByText("Save changes")));
      // The new RPC is on the recorded chain: saved without a warning.
      await waitFor(() =>
        expect(store.getState().networks.available).toEqual([MAINNET, SHADOWNET, updatedNetwork])
      );
      expect(fetchChainId).toHaveBeenCalledExactlyOnceWith(updatedNetwork.rpcUrl);
    });

    describe("when the new RPC is on another chain", () => {
      const changeRpc = async (user: ReturnType<typeof userEvent.setup>) => {
        render(<UpsertNetworkModal network={customNetwork} />, { store });
        await act(() => user.clear(screen.getByLabelText("RPC URL")));
        await act(() => user.type(screen.getByLabelText("RPC URL"), updatedNetwork.rpcUrl));
        await act(() => user.click(screen.getByText("Save changes")));
      };

      beforeEach(() => {
        vi.mocked(fetchChainId).mockResolvedValue(MAINNET.chainId!);
      });

      it("warns and saves nothing, also when saved again", async () => {
        const user = userEvent.setup();
        await changeRpc(user);

        await waitFor(() =>
          expect(screen.getByTestId("network-save-notice")).toHaveTextContent(CHAIN_CHANGED)
        );
        await act(() => user.click(screen.getByText("Save changes")));

        expect(fetchChainId).toHaveBeenCalledTimes(2);
        expect(screen.getByTestId("network-save-notice")).toHaveTextContent(CHAIN_CHANGED);
        expect(store.getState().networks.available).toEqual([MAINNET, SHADOWNET, customNetwork]);
      });

      it("records the new chain when the user saves anyway", async () => {
        const user = userEvent.setup();
        await changeRpc(user);

        await act(() => user.click(screen.getByRole("button", { name: "Save anyway" })));

        await waitFor(() =>
          expect(store.getState().networks.available).toEqual([
            MAINNET,
            SHADOWNET,
            { ...customNetwork, rpcUrl: updatedNetwork.rpcUrl, chainId: MAINNET.chainId },
          ])
        );
      });
    });

    it("ignores trailing slashes", async () => {
      const user = userEvent.setup();
      render(<UpsertNetworkModal network={customNetwork} />, { store });

      await act(() => user.clear(screen.getByLabelText("RPC URL")));
      await act(() => user.clear(screen.getByLabelText("Tzkt API URL")));
      await act(() => user.clear(screen.getByLabelText("Tzkt Explorer URL")));
      await act(() => user.clear(screen.getByLabelText("Buy tez URL")));
      await act(() => user.type(screen.getByLabelText("RPC URL"), updatedNetwork.rpcUrl + "///"));
      await act(() =>
        user.type(screen.getByLabelText("Tzkt API URL"), updatedNetwork.tzktApiUrl + "///")
      );
      await act(() =>
        user.type(
          screen.getByLabelText("Tzkt Explorer URL"),
          updatedNetwork.tzktExplorerUrl + "/////"
        )
      );

      expect(screen.getByText("Save changes")).toBeEnabled();

      await act(() => user.click(screen.getByText("Save changes")));
      await waitFor(() =>
        expect(store.getState().networks.available).toEqual([MAINNET, SHADOWNET, updatedNetwork])
      );
    });
  });

  describe("URL fields validation", () => {
    const urlFields = [
      { label: "RPC URL", required: true },
      { label: "Tzkt API URL", required: true },
      { label: "Tzkt Explorer URL", required: true },
      { label: "Buy tez URL", required: false },
    ];

    it.each(urlFields)("validates $label field", async ({ label, required }) => {
      const user = userEvent.setup();
      render(<UpsertNetworkModal />, { store });

      await user.type(screen.getByLabelText(label), "invalid-url");
      await user.tab();

      await waitFor(() => {
        expect(screen.getByText(`Enter a valid ${label}`)).toBeVisible();
      });

      await user.clear(screen.getByLabelText(label));
      await user.tab();

      if (required) {
        await waitFor(() => {
          expect(screen.getByText(`${label} is required`)).toBeVisible();
        });
      } else {
        await waitFor(() => {
          expect(screen.queryByText(`${label} is required`)).not.toBeInTheDocument();
        });
      }

      await user.type(screen.getByLabelText(label), "https://valid-url.com");
      await user.tab();

      await waitFor(() => {
        expect(screen.queryByText(`Enter a valid ${label}`)).not.toBeInTheDocument();
      });
      expect(screen.queryByText(`${label} is required`)).not.toBeInTheDocument();
    });
  });

  describe("create mode", () => {
    describe("name field", () => {
      it("validates uniqueness", async () => {
        render(<UpsertNetworkModal />, { store });
        fireEvent.change(screen.getByLabelText("Name"), { target: { value: MAINNET.name } });
        fireEvent.blur(screen.getByLabelText("Name"));
        await waitFor(() => {
          expect(screen.getByText("Network with this name already exists")).toBeInTheDocument();
        });
      });

      it("validates presence", async () => {
        render(<UpsertNetworkModal />, { store });
        fireEvent.blur(screen.getByLabelText("Name"));
        await waitFor(() => {
          expect(screen.getByText("Name is required")).toBeInTheDocument();
        });
      });
    });

    it("validates RPC URL field presence", async () => {
      render(<UpsertNetworkModal />, { store });
      fireEvent.blur(screen.getByLabelText("RPC URL"));
      await waitFor(() => {
        expect(screen.getByText("RPC URL is required")).toBeInTheDocument();
      });
    });

    it("validates Tzkt API URL field presence", async () => {
      render(<UpsertNetworkModal />, { store });
      fireEvent.blur(screen.getByLabelText("Tzkt API URL"));
      await waitFor(() => {
        expect(screen.getByText("Tzkt API URL is required")).toBeInTheDocument();
      });
    });

    it("validates Tzkt Explorer URL field presence", async () => {
      render(<UpsertNetworkModal />, { store });
      fireEvent.blur(screen.getByLabelText("Tzkt Explorer URL"));
      await waitFor(() => {
        expect(screen.getByText("Tzkt Explorer URL is required")).toBeInTheDocument();
      });
    });

    it("creates a new network with the chain its RPC reports", async () => {
      const user = userEvent.setup();
      render(<UpsertNetworkModal />, { store });
      await fillInCustomNetwork(user);

      fireEvent.click(screen.getByText("Add network"));
      await waitFor(() => {
        expect(store.getState().networks.available).toEqual([MAINNET, SHADOWNET, customNetwork]);
      });
      expect(fetchChainId).toHaveBeenCalledExactlyOnceWith(customNetwork.rpcUrl);
    });

    it("does not save a network whose RPC reports no chain", async () => {
      const message =
        "Maroni couldn't get a chain ID from this RPC. Check the RPC URL and try again.";
      vi.mocked(fetchChainId).mockRejectedValue(new CustomError(message));
      const user = userEvent.setup();
      render(<UpsertNetworkModal />, { store });
      await fillInCustomNetwork(user);

      fireEvent.click(screen.getByText("Add network"));

      await waitFor(() =>
        expect(screen.getByTestId("network-save-notice")).toHaveTextContent(message)
      );
      expect(screen.queryByRole("button", { name: "Save anyway" })).not.toBeInTheDocument();
      expect(store.getState().networks.available).toEqual([MAINNET, SHADOWNET]);
    });
  });
});
