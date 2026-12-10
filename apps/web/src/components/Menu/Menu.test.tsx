import { useColorMode } from "@maroni/components/ui";
import { mockImplicitAccount } from "@maroni/core";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  makeStore,
  useDownloadBackupFile,
  walletKit,
} from "@maroni/state";
import {
  checkElementsRenderInCorrectOrder,
  getButtonByName,
  mockWindowLocation,
  queryButtonByName,
  restoreOriginalWindowLocation,
} from "@maroni/test-utils";

import { AddressBookMenu } from "./AddressBookMenu/AddressBookMenu";
import { AppsMenu } from "./AppsMenu/AppsMenu";
import { LogoutModal } from "./LogoutModal";
import { Menu } from "./Menu";
import {
  dynamicDrawerContextMock,
  dynamicModalContextMock,
  renderInDrawer,
  screen,
  userEvent,
  waitFor,
} from "../../testUtils";
import { clearQueryCacheBeforeLeaving } from "../../utils/queryCache";
import { OnboardOptionsModal } from "../Onboarding/OnboardOptions";
import { ChangePasswordMenu } from "./ChangePasswordMenu/ChangePasswordMenu";
import { ErrorLogsMenu } from "./ErrorLogsMenu/ErrorLogsMenu";
import { NetworkMenu } from "./NetworkMenu/NetworkMenu";

vi.mock("@maroni/components/ui", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/components/ui")),
  useColorMode: vi.fn(),
}));

vi.mock("@maroni/state", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@maroni/state")),
  useDownloadBackupFile: vi.fn(),
  walletKit: {
    core: {},
    metadata: {
      name: "AppMenu test",
      description: "Umami Wallet with WalletConnect",
      url: "https://umamiwallet.com",
      icons: ["https://umamiwallet.com/assets/favicon-32-45gq0g6M.png"],
    },
    getActiveSessions: vi.fn(),
  },
  createWalletKit: vi.fn(),
}));

vi.mock("../../utils/queryCache", () => ({
  clearQueryCacheBeforeLeaving: vi.fn().mockResolvedValue(undefined),
}));

let store: MaroniStore;
const account = mockImplicitAccount(0);
const onWalletConnect = vi.fn().mockResolvedValue(undefined);

const ADD_ACCOUNT = "Add account";
const ADDRESS_BOOK = "Address book";
const APPS = "Apps";
const DARK_MODE = "Dark mode";
const SIGN_OUT = "Sign Out";
const PASSWORD = "Password";
const ERROR_LOGS = "Error logs";
const SAVE_BACKUP = "Save backup";
const NETWORK = "Network";
const LOCK_MARONI = "Lock Maroni";

const unverifiedUserMenuItems = [ADD_ACCOUNT, DARK_MODE, SIGN_OUT, PASSWORD, ERROR_LOGS];

beforeEach(() => {
  store = makeStore();
  addTestAccount(store, account);
  store.dispatch(accountsActions.setCurrent(account.address.pkh));
});

describe("<Menu />", () => {
  beforeEach(() => {
    vi.mocked(useColorMode).mockReturnValue({
      colorMode: "light",
      toggleColorMode: vi.fn(),
      setColorMode: vi.fn(),
    });
  });

  describe("when user is verified", () => {
    beforeAll(() => {
      mockWindowLocation();
    });
    afterAll(() => {
      restoreOriginalWindowLocation();
    });

    it("renders menu items in the correct order", async () => {
      const verifiedMenuItems = [
        ADD_ACCOUNT,
        ADDRESS_BOOK,
        PASSWORD,
        SAVE_BACKUP,
        APPS,
        NETWORK,
        ERROR_LOGS,
        DARK_MODE,
        LOCK_MARONI,
        SIGN_OUT,
      ];

      await renderInDrawer(<Menu onWalletConnect={onWalletConnect} />, store);
      checkElementsRenderInCorrectOrder(
        verifiedMenuItems.map(btnName => () => getButtonByName(btnName))
      );
    });

    it.each([
      ["Address book", () => <AddressBookMenu />],
      ["Apps", () => <AppsMenu onWalletConnect={onWalletConnect} />],
      ["Password", () => <ChangePasswordMenu />],
      ["Network", () => <NetworkMenu />],
      ["Error logs", () => <ErrorLogsMenu />],
    ])("opens %s menu correctly", async (label, renderMenu) => {
      const user = userEvent.setup();
      const { openWith } = dynamicDrawerContextMock;
      vi.spyOn(walletKit, "getActiveSessions").mockImplementation(() => ({}));

      await renderInDrawer(<Menu onWalletConnect={onWalletConnect} />, store);

      await user.click(screen.getByText(label));
      expect(openWith).toHaveBeenCalledWith(renderMenu());
    });

    it("opens Logout menu correctly", async () => {
      const user = userEvent.setup();
      const { openWith } = dynamicModalContextMock;

      await renderInDrawer(<Menu onWalletConnect={onWalletConnect} />, store);

      await user.click(getButtonByName(SIGN_OUT));
      expect(openWith).toHaveBeenCalledWith(<LogoutModal />);
    });

    it("calls downloadBackupFile function when Save Backup is clicked", async () => {
      const user = userEvent.setup();
      const mockDownloadBackupFile = vi.fn();
      vi.mocked(useDownloadBackupFile).mockReturnValue(mockDownloadBackupFile);

      await renderInDrawer(<Menu onWalletConnect={onWalletConnect} />, store);

      await user.click(getButtonByName(SAVE_BACKUP));

      expect(mockDownloadBackupFile).toHaveBeenCalled();
    });

    it("calls toggleColorMode once when Dark mode row or switch is clicked and reflects checked state", async () => {
      const user = userEvent.setup();
      await renderInDrawer(<Menu onWalletConnect={onWalletConnect} />, store);

      const themeSwitch = screen.getByRole("switch", { name: DARK_MODE });
      expect(themeSwitch).toHaveAttribute("aria-checked", "false");

      await user.click(themeSwitch);
      expect(useColorMode().toggleColorMode).toHaveBeenCalledTimes(1);

      await user.click(getButtonByName(DARK_MODE));
      expect(useColorMode().toggleColorMode).toHaveBeenCalledTimes(2);
    });

    it("clears the session and the cached wallet data before reloading the window when 'Lock Maroni' is clicked", async () => {
      const { promise: clearing, resolve: finishClearing } = Promise.withResolvers<void>();
      vi.mocked(clearQueryCacheBeforeLeaving).mockReturnValueOnce(clearing);
      const user = userEvent.setup();
      await renderInDrawer(<Menu onWalletConnect={onWalletConnect} />, store);
      const lockButton = getButtonByName(LOCK_MARONI);
      await user.click(lockButton);

      expect(window.sessionStorage.clear).toHaveBeenCalled();
      expect(clearQueryCacheBeforeLeaving).toHaveBeenCalledTimes(1);
      expect(window.location.reload).not.toHaveBeenCalled();
      expect(lockButton).toBeDisabled();

      await user.click(lockButton);
      expect(clearQueryCacheBeforeLeaving).toHaveBeenCalledTimes(1);

      finishClearing();
      await waitFor(() => expect(window.location.reload).toHaveBeenCalledTimes(1));
    });

    it("still reloads the window when clearing the cached wallet data fails after 'Lock Maroni' is clicked", async () => {
      vi.mocked(clearQueryCacheBeforeLeaving).mockRejectedValueOnce(new Error("Clearing failed"));
      const user = userEvent.setup();
      await renderInDrawer(<Menu onWalletConnect={onWalletConnect} />, store);
      await user.click(getButtonByName(LOCK_MARONI));

      expect(window.sessionStorage.clear).toHaveBeenCalled();
      await waitFor(() => expect(window.location.reload).toHaveBeenCalledTimes(1));
    });

    it("opens Add Account modal when Add Account button is clicked", async () => {
      const { openWith } = dynamicModalContextMock;
      const user = userEvent.setup();
      await renderInDrawer(<Menu onWalletConnect={onWalletConnect} />, store);

      await user.click(getButtonByName(ADD_ACCOUNT));

      expect(openWith).toHaveBeenCalledWith(<OnboardOptionsModal />);
    });
  });

  describe("when user is unverified", () => {
    beforeEach(() => {
      store.dispatch(
        accountsActions.setIsVerified({
          pkh: account.address.pkh,
          isVerified: false,
        })
      );
    });

    it("renders menu items correctly", async () => {
      await renderInDrawer(<Menu onWalletConnect={onWalletConnect} />, store);
      unverifiedUserMenuItems.forEach(btnName => expect(getButtonByName(btnName)).toBeVisible());

      expect(queryButtonByName(ADDRESS_BOOK)).not.toBeInTheDocument();
      expect(queryButtonByName(SAVE_BACKUP)).not.toBeInTheDocument();
      expect(queryButtonByName(APPS)).not.toBeInTheDocument();
      expect(queryButtonByName(NETWORK)).not.toBeInTheDocument();
      expect(queryButtonByName(LOCK_MARONI)).not.toBeInTheDocument();
    });

    it("opens Add account modal when Add account button is clicked", async () => {
      const { openWith } = dynamicModalContextMock;
      const user = userEvent.setup();
      await renderInDrawer(<Menu onWalletConnect={onWalletConnect} />, store);

      await user.click(getButtonByName(ADD_ACCOUNT));

      expect(openWith).toHaveBeenCalledWith(<OnboardOptionsModal />);
    });
  });

  describe.each([
    { selectedAccount: "verified", isVerifiedSelected: true },
    { selectedAccount: "unverified", isVerifiedSelected: false },
  ])(
    "when the user has multiple accounts (one verified and one unverified), and the $selectedAccount account is selected",
    ({ isVerifiedSelected }) => {
      const unverifiedAccount = mockImplicitAccount(1);

      beforeEach(() => {
        addTestAccount(store, unverifiedAccount);
        store.dispatch(
          accountsActions.setIsVerified({
            pkh: unverifiedAccount.address.pkh,
            isVerified: false,
          })
        );

        if (isVerifiedSelected) {
          store.dispatch(accountsActions.setCurrent(account.address.pkh));
        } else {
          store.dispatch(accountsActions.setCurrent(unverifiedAccount.address.pkh));
        }
      });

      it("renders menu items correctly", async () => {
        await renderInDrawer(<Menu onWalletConnect={onWalletConnect} />, store);

        expect(getButtonByName(ADDRESS_BOOK)).toBeVisible();
        expect(getButtonByName(ADD_ACCOUNT)).toBeVisible();
        expect(getButtonByName(SAVE_BACKUP)).toBeVisible();
        expect(getButtonByName(APPS)).toBeVisible();
        expect(getButtonByName(DARK_MODE)).toBeVisible();
        expect(getButtonByName(SIGN_OUT)).toBeVisible();
        expect(getButtonByName(PASSWORD)).toBeVisible();
        expect(getButtonByName(ERROR_LOGS)).toBeVisible();
        expect(getButtonByName(LOCK_MARONI)).toBeVisible();

        if (isVerifiedSelected) {
          expect(getButtonByName(NETWORK)).toBeVisible();
        } else {
          expect(queryButtonByName(NETWORK)).not.toBeInTheDocument();
        }
      });

      it.each([
        ["Address book", () => <AddressBookMenu />],
        ["Apps", () => <AppsMenu onWalletConnect={onWalletConnect} />],
        ["Password", () => <ChangePasswordMenu />],
        ["Error logs", () => <ErrorLogsMenu />],
      ])("opens %s menu correctly", async (label, renderMenu) => {
        const user = userEvent.setup();
        const { openWith } = dynamicDrawerContextMock;
        vi.spyOn(walletKit, "getActiveSessions").mockImplementation(() => ({}));

        await renderInDrawer(<Menu onWalletConnect={onWalletConnect} />, store);

        await user.click(screen.getByText(label));
        expect(openWith).toHaveBeenCalledWith(renderMenu());
      });

      it("opens LogoutModal modal when Sign Out button is clicked", async () => {
        const user = userEvent.setup();
        const { openWith } = dynamicModalContextMock;

        await renderInDrawer(<Menu onWalletConnect={onWalletConnect} />, store);

        await user.click(getButtonByName(SIGN_OUT));
        expect(openWith).toHaveBeenCalledWith(<LogoutModal />);
      });

      it("calls downloadBackupFile function when Save Backup is clicked", async () => {
        const user = userEvent.setup();
        const mockDownloadBackupFile = vi.fn();
        vi.mocked(useDownloadBackupFile).mockReturnValue(mockDownloadBackupFile);

        await renderInDrawer(<Menu onWalletConnect={onWalletConnect} />, store);

        await user.click(getButtonByName(SAVE_BACKUP));

        expect(mockDownloadBackupFile).toHaveBeenCalled();
      });

      it("calls toggleColorMode function when Dark mode is clicked", async () => {
        const user = userEvent.setup();
        await renderInDrawer(<Menu onWalletConnect={onWalletConnect} />, store);

        await user.click(getButtonByName(DARK_MODE));

        expect(useColorMode().toggleColorMode).toHaveBeenCalledTimes(1);
      });

      it("opens Add Account modal when Add Account button is clicked", async () => {
        const { openWith } = dynamicModalContextMock;
        const user = userEvent.setup();
        await renderInDrawer(<Menu onWalletConnect={onWalletConnect} />, store);

        await user.click(getButtonByName(ADD_ACCOUNT));

        expect(openWith).toHaveBeenCalledWith(<OnboardOptionsModal />);
      });
    }
  );
});
