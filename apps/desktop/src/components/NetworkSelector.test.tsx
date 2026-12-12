import { type MaroniStore, makeStore, networksActions } from "@maroni/state";
import { SHADOWNET } from "@maroni/tezos";

import { NetworkSelector } from "./NetworkSelector";
import { act, render, screen, userEvent } from "../mocks/testUtils";

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
});

describe("<NetworkSelector />", () => {
  it("shows the current network", () => {
    render(<NetworkSelector />, { store });

    expect(screen.getByTestId("network-selector")).toHaveTextContent("Mainnet");
  });

  it("changes the selected network globally", async () => {
    const user = userEvent.setup();
    render(<NetworkSelector />, { store });

    await act(() => user.click(screen.getByTestId("network-selector")));
    await act(() => user.click(screen.getByText("Shadownet")));

    expect(screen.getByTestId("network-selector")).toHaveTextContent("Shadownet");
    expect(store.getState().networks.current).toEqual(SHADOWNET);
  });

  it("names a network the user added exactly as they named it", () => {
    const custom = { ...SHADOWNET, name: "myNode (local)", rpcUrl: "http://localhost:8732" };
    store.dispatch(networksActions.upsertNetwork(custom));
    store.dispatch(networksActions.setCurrent(custom));
    render(<NetworkSelector />, { store });

    expect(screen.getByTestId("network-selector")).toHaveTextContent("myNode (local)");
  });
});
