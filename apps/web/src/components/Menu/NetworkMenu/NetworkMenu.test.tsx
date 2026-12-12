import { type MaroniStore, makeStore, networksActions } from "@maroni/state";
import type * as MaroniState from "@maroni/state";
import { MAINNET, SHADOWNET } from "@maroni/tezos";

import { EditNetworkMenu } from "./EditNetworkMenu";
import { NetworkMenu } from "./NetworkMenu";
import {
  dynamicDrawerContextMock,
  renderInDrawer,
  screen,
  userEvent,
  within,
} from "../../../testUtils";

vi.mock("@maroni/state", async () => {
  const actual = await vi.importActual<typeof MaroniState>("@maroni/state");
  return {
    ...actual,
    useAppDispatch: () => vi.fn(),
    networksActions: {
      ...actual.networksActions,
      removeNetwork: vi.fn(),
    },
  };
});

describe("<NetworkMenu />", () => {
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
  ])("renders the $network.name network as $shownAs", async ({ network, shownAs }) => {
    await renderInDrawer(<NetworkMenu />, store);

    const item = within(screen.getByTestId(`network-${network.name}`));
    expect(item.getByText(shownAs, { exact: true })).toBeVisible();
    expect(screen.getByTestId(`network-${network.name}`)).toHaveTextContent(network.rpcUrl);
  });

  it("renders popover menu only for custom networks", async () => {
    const user = userEvent.setup();
    await renderInDrawer(<NetworkMenu />, store);

    const element = screen.getByTestId("network-custom");
    expect(within(element).getByTestId("popover-menu")).toBeInTheDocument();

    await user.click(screen.getByTestId("popover-menu"));

    expect(screen.getByTestId("popover-content")).toHaveTextContent("Edit");
    expect(screen.getByTestId("popover-content")).toHaveTextContent("Remove");

    [MAINNET, SHADOWNET].forEach(network => {
      const element = screen.getByTestId(`network-${network.name}`);
      expect(within(element).queryByTestId("popover-menu")).not.toBeInTheDocument();
    });
  });

  it("opens add network modal on add button click", async () => {
    const user = userEvent.setup();
    await renderInDrawer(<NetworkMenu />, store);

    const { openWith } = dynamicDrawerContextMock;

    await user.click(screen.getByRole("button", { name: "Add new" }));

    expect(openWith).toHaveBeenCalledWith(<EditNetworkMenu />);
  });

  it("opens edit network modal on edit button click", async () => {
    const user = userEvent.setup();
    await renderInDrawer(<NetworkMenu />, store);

    const { openWith } = dynamicDrawerContextMock;

    await user.click(screen.getByTestId("popover-menu"));
    await user.click(screen.getByTestId("edit-network"));

    expect(openWith).toHaveBeenCalledWith(<EditNetworkMenu network={customNetwork} />);
  });

  it("removes network on remove button click", async () => {
    const mockRemoveNetwork = vi.fn();
    vi.mocked(networksActions.removeNetwork).mockImplementation(mockRemoveNetwork);

    const user = userEvent.setup();
    await renderInDrawer(<NetworkMenu />, store);

    await user.click(screen.getByTestId("popover-menu"));
    await user.click(screen.getByTestId("remove-network"));

    expect(mockRemoveNetwork).toHaveBeenCalledWith(customNetwork);
  });
});
