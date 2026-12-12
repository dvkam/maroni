import { type MaroniStore, makeStore, networksActions } from "@maroni/state";
import { MAINNET, SHADOWNET } from "@maroni/tezos";

import { NetworkSettingsDrawerBody } from "./NetworkSettingsDrawerBody";
import { render, screen, within } from "../../../mocks/testUtils";

describe("<NetworkSettingsDrawerBody />", () => {
  const customNetwork = { ...SHADOWNET, name: "custom" };
  let store: MaroniStore;

  beforeEach(() => {
    store = makeStore();
    store.dispatch(networksActions.upsertNetwork(customNetwork));
  });

  it.each([
    { network: MAINNET, shownAs: "Mainnet" },
    { network: SHADOWNET, shownAs: "Shadownet" },
    { network: customNetwork, shownAs: "custom" },
  ])("renders the $network.name network as $shownAs", ({ network, shownAs }) => {
    render(<NetworkSettingsDrawerBody />, { store });

    expect(
      within(screen.getByTestId(`network-${network.name}`)).getByRole("heading")
    ).toHaveTextContent(new RegExp(`^${shownAs}$`));
    expect(screen.getByTestId(`network-${network.name}`)).toHaveTextContent(network.rpcUrl);
  });

  it("renders popover menu only for custom networks", () => {
    render(<NetworkSettingsDrawerBody />, { store });

    const element = screen.getByTestId("network-custom");
    expect(within(element).getByTestId("popover-menu")).toBeInTheDocument();

    [MAINNET, SHADOWNET].forEach(network => {
      const element = screen.getByTestId(`network-${network.name}`);
      expect(within(element).queryByTestId("popover-menu")).not.toBeInTheDocument();
    });
  });
});
