import { mockSocialAccount } from "@maroni/core";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  addTestAccounts,
  makeStore,
  useRemoveAccount,
} from "@maroni/state";

import { RemoveAccountModal } from "./RemoveAccountModal";
import {
  act,
  dynamicModalContextMock,
  renderInModal,
  screen,
  userEvent,
  waitFor,
} from "../../testUtils";

const accounts = [mockSocialAccount(0), mockSocialAccount(1)] as const;

let store: MaroniStore;

beforeEach(() => {
  store = makeStore();
});

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  useRemoveAccount: vi.fn(),
}));

describe("<RemoveAccountModal />", () => {
  const mockRemoveAccount = vi.fn();

  beforeEach(() => {
    vi.mocked(useRemoveAccount).mockReturnValue(mockRemoveAccount);
  });

  it("renders with default description and button label", async () => {
    addTestAccounts(store, [...accounts]);
    store.dispatch(accountsActions.setDefaultAccount());
    await renderInModal(<RemoveAccountModal account={accounts[1]} />, store);

    await waitFor(() => expect(screen.getByText("Remove account")).toBeVisible());
    expect(
      await screen.findByText(
        text =>
          text.includes(
            "Are you sure you want to remove this account? You will need to manually import it again."
          ),
        {},
        { timeout: 5000 }
      )
    ).toBeVisible();
    expect(screen.getByText("Remove")).toBeVisible();
  });

  it("renders with off-board description and button label when it's the last implicit account", async () => {
    addTestAccount(store, accounts[0]);
    store.dispatch(accountsActions.setDefaultAccount());
    await renderInModal(<RemoveAccountModal account={accounts[0]} />, store);

    await waitFor(() => expect(screen.getByText("Remove account")).toBeVisible());
    expect(screen.getByText("Remove & off-board")).toBeVisible();
    expect(
      await screen.findByText(
        text => text.includes("Removing your default account will off-board you from Umami"),
        {},
        { timeout: 5000 }
      )
    ).toBeVisible();
  });

  it("handles account removal and navigates correctly when only one account", async () => {
    addTestAccount(store, accounts[0]);
    store.dispatch(accountsActions.setDefaultAccount());
    const { onClose } = dynamicModalContextMock;
    const user = userEvent.setup();

    await renderInModal(<RemoveAccountModal account={accounts[0]} />, store);

    await act(() => user.click(screen.getByText("Remove & off-board")));

    expect(onClose).toHaveBeenCalled();
  });

  it("handles account removal and goes back correctly", async () => {
    addTestAccounts(store, [...accounts]);
    store.dispatch(accountsActions.setDefaultAccount());
    const user = userEvent.setup();
    const { goBack } = dynamicModalContextMock;

    await renderInModal(<RemoveAccountModal account={accounts[1]} />, store);

    await act(() => user.click(screen.getByText("Remove")));

    expect(goBack).toHaveBeenCalled();
  });
});
