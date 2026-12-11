import { type MaroniStore, makeStore, networksActions } from "@maroni/state";
import type * as MaroniTezosModule from "@maroni/tezos";
import { MAINNET, SHADOWNET, fetchChainId } from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { EditNetworkMenu } from "./EditNetworkMenu";
import {
  type UserEvent,
  act,
  fireEvent,
  renderInDrawer,
  screen,
  userEvent,
  waitFor,
} from "../../../testUtils";

vi.mock("@maroni/tezos", async importOriginal => ({
  ...(await importOriginal<typeof MaroniTezosModule>()),
  fetchChainId: vi.fn(),
}));

const customNetwork = { ...SHADOWNET, name: "custom" };

const CHAIN_CHANGED =
  "This RPC is on a different chain than before. Operations prepared on the old one won't be sent.";

const fillInCustomNetwork = async (user: UserEvent) => {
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
    expect(screen.getByRole("button", { name: "Add network" })).toBeEnabled();
  });
};

let store: MaroniStore;
beforeEach(() => {
  store = makeStore();
  vi.mocked(fetchChainId).mockResolvedValue(SHADOWNET.chainId!);
});

describe("<EditNetworkMenu />", () => {
  describe("edit mode", () => {
    const updatedNetwork = {
      ...customNetwork,
      rpcUrl: "https://rpc.com",
      tzktApiUrl: "https://tzkt.com",
      tzktExplorerUrl: "https://explorer.com",
      buyTezUrl: "",
    };

    beforeEach(() => {
      store.dispatch(networksActions.upsertNetwork(customNetwork));
    });

    it("doesn't render name field", async () => {
      await renderInDrawer(<EditNetworkMenu network={MAINNET} />, store);

      expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
    });

    describe("when the new RPC is on another chain", () => {
      const changeRpc = async (user: UserEvent) => {
        await renderInDrawer(<EditNetworkMenu network={customNetwork} />, store);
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
        expect(fetchChainId).toHaveBeenLastCalledWith(updatedNetwork.rpcUrl);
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

    it("saves the updates", async () => {
      const user = userEvent.setup();
      await renderInDrawer(<EditNetworkMenu network={customNetwork} />, store);

      await act(() => user.clear(screen.getByLabelText("RPC URL")));
      await act(() => user.clear(screen.getByLabelText("Tzkt API URL")));
      await act(() => user.clear(screen.getByLabelText("Tzkt Explorer URL")));
      await act(() => user.clear(screen.getByLabelText("Buy tez URL")));
      await act(() => user.type(screen.getByLabelText("RPC URL"), updatedNetwork.rpcUrl));
      await act(() => user.type(screen.getByLabelText("Tzkt API URL"), updatedNetwork.tzktApiUrl));
      await act(() =>
        user.type(screen.getByLabelText("Tzkt Explorer URL"), updatedNetwork.tzktExplorerUrl)
      );

      await waitFor(() => {
        expect(screen.getByText("Save changes")).toBeEnabled();
      });

      await act(() => user.click(screen.getByText("Save changes")));
      // The new RPC is on the recorded chain: saved without a warning.
      await waitFor(() =>
        expect(store.getState().networks.available).toEqual([MAINNET, SHADOWNET, updatedNetwork])
      );
      expect(fetchChainId).toHaveBeenCalledExactlyOnceWith(updatedNetwork.rpcUrl);
      expect(screen.queryByTestId("network-save-notice")).not.toBeInTheDocument();
    });

    it("ignores trailing slashes", async () => {
      const user = userEvent.setup();
      await renderInDrawer(<EditNetworkMenu network={customNetwork} />, store);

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

    // Tabbing out of the last field ("Buy tez URL") lands on the drawer's focus-trap guard, which
    // moves focus to the Close button one animation frame later. Wait for that move: otherwise it
    // can land in the middle of the next `user.type` and send the rest of the keystrokes to the
    // Close button, leaving a truncated URL in the field.
    const tabOut = async (user: UserEvent) => {
      await user.tab();
      await waitFor(() => {
        expect(document.activeElement).not.toHaveAttribute("data-base-ui-focus-guard");
      });
    };

    it.each(urlFields)("validates $label field", async ({ label, required }) => {
      const user = userEvent.setup();
      await renderInDrawer(<EditNetworkMenu />, store);

      await user.type(screen.getByLabelText(label), "invalid-url");
      await tabOut(user);

      await waitFor(() => {
        expect(screen.getByText(`Enter a valid ${label}`)).toBeVisible();
      });

      await user.clear(screen.getByLabelText(label));
      await tabOut(user);

      if (required) {
        await waitFor(() => {
          expect(screen.getByText(`${label} is required`)).toBeVisible();
        });
      } else {
        await waitFor(() => {
          expect(screen.queryByText(`Enter a valid ${label}`)).not.toBeInTheDocument();
        });
        expect(screen.queryByText(`${label} is required`)).not.toBeInTheDocument();
      }

      await user.type(screen.getByLabelText(label), "https://valid-url.com");
      expect(screen.getByLabelText(label)).toHaveValue("https://valid-url.com");
      await tabOut(user);

      await waitFor(() => {
        expect(screen.queryByText(`Enter a valid ${label}`)).not.toBeInTheDocument();
      });
      expect(screen.queryByText(`${label} is required`)).not.toBeInTheDocument();
    });
  });

  describe("create mode", () => {
    describe("name field", () => {
      it("validates uniqueness", async () => {
        await renderInDrawer(<EditNetworkMenu />, store);
        fireEvent.change(screen.getByLabelText("Name"), { target: { value: MAINNET.name } });
        fireEvent.blur(screen.getByLabelText("Name"));
        await waitFor(() => {
          expect(screen.getByText("Network with this name already exists")).toBeVisible();
        });
      });

      it("validates presence", async () => {
        await renderInDrawer(<EditNetworkMenu />, store);
        fireEvent.blur(screen.getByLabelText("Name"));
        await waitFor(() => {
          expect(screen.getByText("Name is required")).toBeVisible();
        });
      });
    });

    it("validates RPC URL field presence", async () => {
      await renderInDrawer(<EditNetworkMenu />, store);
      fireEvent.blur(screen.getByLabelText("RPC URL"));
      await waitFor(() => {
        expect(screen.getByText("RPC URL is required")).toBeVisible();
      });
    });

    it("validates Tzkt API URL field presence", async () => {
      await renderInDrawer(<EditNetworkMenu />, store);
      fireEvent.blur(screen.getByLabelText("Tzkt API URL"));
      await waitFor(() => {
        expect(screen.getByText("Tzkt API URL is required")).toBeVisible();
      });
    });

    it("validates Tzkt Explorer URL field presence", async () => {
      await renderInDrawer(<EditNetworkMenu />, store);
      fireEvent.blur(screen.getByLabelText("Tzkt Explorer URL"));
      await waitFor(() => {
        expect(screen.getByText("Tzkt Explorer URL is required")).toBeVisible();
      });
    });

    it("creates a new network with the chain its RPC reports", async () => {
      const user = userEvent.setup();
      await renderInDrawer(<EditNetworkMenu />, store);
      await fillInCustomNetwork(user);

      await user.click(screen.getByRole("button", { name: "Add network" }));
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
      await renderInDrawer(<EditNetworkMenu />, store);
      await fillInCustomNetwork(user);

      await user.click(screen.getByRole("button", { name: "Add network" }));

      await waitFor(() =>
        expect(screen.getByTestId("network-save-notice")).toHaveTextContent(message)
      );
      expect(screen.queryByRole("button", { name: "Save anyway" })).not.toBeInTheDocument();
      expect(store.getState().networks.available).toEqual([MAINNET, SHADOWNET]);
    });
  });
});
