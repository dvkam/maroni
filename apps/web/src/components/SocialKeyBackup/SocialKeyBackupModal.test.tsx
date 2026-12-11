import { type SocialAccount, mockSocialAccount } from "@maroni/core";
import { forIDP } from "@maroni/social-auth";
import {
  type MaroniStore,
  accountsActions,
  addTestAccount,
  makeStore,
  mockToast,
} from "@maroni/state";
import { formatPkh, getPublicKeyPairFromSk } from "@maroni/tezos";

import {
  REVEAL_TIMEOUT_MS,
  SIGN_IN_TIMEOUT_MS,
  SocialKeyBackupModal,
} from "./SocialKeyBackupModal";
import { act, fireEvent, renderInModal, screen, userEvent, waitFor, within } from "../../testUtils";

vi.mock("@maroni/social-auth", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  forIDP: vi.fn(),
}));

// Public test fixtures from the repository, not real wallets.
const KEY = "spsk24EJohZHJkZnWEzj3w9wE7BFARpFmq5WAo9oTtqjdJ2t4pyoB3";
const OTHER_KEY = "spsk2jm29sHC99HDi64VBpSwEMZRQ7WfHdvQPVMZCkyWyR4spBrtRW";

let account: SocialAccount;
let store: MaroniStore;
let getCredentials: ReturnType<typeof vi.fn>;

const credentials = (secretKey: string, email = "dana.k@example.com") => ({
  secretKey,
  id: "id",
  email,
});

const signInReturns = (
  result: Promise<ReturnType<typeof credentials>> | (() => Promise<never>)
) => {
  getCredentials = vi.fn(() => (typeof result === "function" ? result() : result));
  vi.mocked(forIDP).mockReturnValue({ getCredentials } as unknown as ReturnType<typeof forIDP>);
};

/** True if the key text appears anywhere in the document, as text or in an attribute. */
const isKeyInDom = (key = KEY) =>
  document.body.textContent.includes(key) ||
  [...document.querySelectorAll("*")].some(element =>
    [...element.attributes].some(attribute => attribute.value.includes(key))
  );

const continueButton = () => screen.getByRole("button", { name: /Continue with Google/ });

const renderFlow = () => renderInModal(<SocialKeyBackupModal account={account} />, store);

const signInAndReveal = async () => {
  await renderFlow();
  await act(() => userEvent.click(continueButton()));
  await screen.findByText("Secret key for dana.k@example.com");
};

beforeAll(async () => {
  const { pk, pkh } = await getPublicKeyPairFromSk(KEY);
  account = {
    ...mockSocialAccount(0, "dana.k@example.com"),
    signInIdentity: "dana.k@example.com",
    pk,
    address: { type: "implicit", pkh },
  };
});

beforeEach(() => {
  store = makeStore();
  addTestAccount(store, account);
  signInReturns(Promise.resolve(credentials(KEY)));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("<SocialKeyBackupModal />", () => {
  it("explains the backup before any sign-in", async () => {
    await renderFlow();

    expect(screen.getByText("Keep a copy that doesn't depend on Google")).toBeVisible();
    expect(screen.getByText("Works without Google")).toBeVisible();
    expect(screen.getByText("Keep it private")).toBeVisible();
    expect(
      screen.getByText(
        "A Google window opens. Choose dana.k@example.com, the account that opened this wallet."
      )
    ).toBeVisible();
    expect(screen.getByRole("img", { name: "Step 1 of 3" })).toBeInTheDocument();
    expect(forIDP).not.toHaveBeenCalled();
  });

  it("asks the provider for credentials inside the click, so the window can open", async () => {
    await renderFlow();
    // The modal loads sign-in code when it opens; let that load settle as it would while the
    // user reads the intro.
    await act(async () => {
      await import("@maroni/social-auth");
    });

    fireEvent.click(continueButton());

    expect(forIDP).toHaveBeenCalledWith("google");
    expect(getCredentials).toHaveBeenCalledTimes(1);
    await screen.findByText("Secret key for dana.k@example.com");
  });

  it("shows the checking state while the sign-in runs", async () => {
    let finish: (value: ReturnType<typeof credentials>) => void = () => {};
    signInReturns(new Promise(resolve => (finish = resolve)));
    await renderFlow();

    fireEvent.click(continueButton());

    expect(await screen.findByText("Checking your sign-in")).toBeVisible();
    expect(screen.getByRole("img", { name: "Step 2 of 3" })).toBeInTheDocument();
    act(() => {
      finish(credentials(KEY));
    });
    await screen.findByText("Secret key for dana.k@example.com");
  });

  describe("reveal step", () => {
    it("keeps the key out of the DOM until it is revealed", async () => {
      await signInAndReveal();

      expect(screen.getByText("Key hidden")).toBeInTheDocument();
      expect(isKeyInDom()).toBe(false);
      expect(screen.getByRole("button", { name: /Reveal key/ })).toHaveAttribute(
        "aria-pressed",
        "false"
      );
      expect(screen.getByText("Make sure no one can see your screen.")).toBeVisible();
    });

    it("reveals the key in groups of six and hides it again", async () => {
      const user = userEvent.setup();
      await signInAndReveal();

      await act(() => user.click(screen.getByRole("button", { name: /Reveal key/ })));

      expect(isKeyInDom()).toBe(true);
      expect(screen.getByText(KEY.slice(0, 6))).toBeVisible();
      expect(screen.getByText("Hides again after 1 minute.")).toBeVisible();
      expect(screen.queryByText("Key hidden")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Hide key/ })).toHaveAttribute(
        "aria-pressed",
        "true"
      );

      await act(() => user.click(screen.getByRole("button", { name: /Hide key/ })));

      expect(isKeyInDom()).toBe(false);
    });

    it("hides the key again after a minute", async () => {
      await signInAndReveal();
      vi.useFakeTimers();

      fireEvent.click(screen.getByRole("button", { name: /Reveal key/ }));
      expect(isKeyInDom()).toBe(true);

      act(() => {
        vi.advanceTimersByTime(REVEAL_TIMEOUT_MS - 1);
      });
      expect(isKeyInDom()).toBe(true);

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(isKeyInDom()).toBe(false);
      expect(REVEAL_TIMEOUT_MS).toBe(60_000);
    });

    it("hides the key when the tab is hidden", async () => {
      await signInAndReveal();
      fireEvent.click(screen.getByRole("button", { name: /Reveal key/ }));
      expect(isKeyInDom()).toBe(true);

      const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      visibility.mockRestore();

      expect(isKeyInDom()).toBe(false);
    });

    it("copies the unbroken key and says so", async () => {
      const user = userEvent.setup();
      const writeText = vi.spyOn(navigator.clipboard, "writeText");
      await signInAndReveal();

      await act(() => user.click(screen.getByRole("button", { name: /Copy key/ })));

      expect(writeText).toHaveBeenCalledWith(KEY);
      expect(screen.getByRole("button", { name: /Copied/ })).toBeVisible();
      expect(screen.getByText("Copied. Paste it into your password manager.")).toBeVisible();
      // Copying does not put the key on screen.
      expect(isKeyInDom()).toBe(false);
    });

    it("tells the user when the browser blocks copying", async () => {
      const user = userEvent.setup();
      vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
      await signInAndReveal();

      await act(() => user.click(screen.getByRole("button", { name: /Copy key/ })));

      expect(screen.getByRole("button", { name: /Couldn't copy/ })).toBeVisible();
      expect(
        screen.getByText("Your browser blocked copying. Reveal the key and copy it by hand.")
      ).toBeVisible();
    });

    it("asks to reveal or copy the key before finishing", async () => {
      const user = userEvent.setup();
      await signInAndReveal();

      await act(() => user.click(screen.getByRole("button", { name: "Finish backup" })));

      expect(screen.getByRole("alert")).toHaveTextContent(
        "Reveal or copy the key before you finish."
      );
      expect(store.getState().accounts.items[0]).not.toHaveProperty("backedUpAt");
    });

    it("asks for the tick box, focuses it and does not mark the account", async () => {
      const user = userEvent.setup();
      await signInAndReveal();
      await act(() => user.click(screen.getByRole("button", { name: /Reveal key/ })));

      await act(() => user.click(screen.getByRole("button", { name: "Finish backup" })));

      const box = screen.getByRole("checkbox", {
        name: "I saved the key somewhere only I can reach",
      });
      expect(screen.getByRole("alert")).toHaveTextContent("Tick the box once the key is saved.");
      expect(box).toHaveFocus();
      expect(box).toHaveAttribute("aria-invalid", "true");
      expect(box).toHaveAccessibleDescription("Tick the box once the key is saved.");
      expect(screen.getByRole("button", { name: "Finish backup" })).toBeEnabled();
      expect(store.getState().accounts.items[0]).not.toHaveProperty("backedUpAt");
    });

    it("marks the account backed up and drops the key on finish", async () => {
      const user = userEvent.setup();
      await signInAndReveal();
      await act(() => user.click(screen.getByRole("button", { name: /Reveal key/ })));
      await act(() =>
        user.click(
          screen.getByRole("checkbox", { name: "I saved the key somewhere only I can reach" })
        )
      );

      await act(() => user.click(screen.getByRole("button", { name: "Finish backup" })));

      expect(screen.getByRole("heading", { name: "Key backed up" })).toHaveFocus();
      expect(screen.getByText(account.address.pkh)).toBeVisible();
      expect(store.getState().accounts.items[0]).toEqual({
        ...account,
        backedUpAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
      });
      expect(isKeyInDom()).toBe(false);
      expect(JSON.stringify(store.getState())).not.toContain(KEY);
      expect(store.getState().errors).toEqual([]);
    });

    it("drops the key when the modal is closed", async () => {
      const user = userEvent.setup();
      await signInAndReveal();
      await act(() => user.click(screen.getByRole("button", { name: /Reveal key/ })));
      expect(isKeyInDom()).toBe(true);

      await act(() => user.click(screen.getByRole("button", { name: "Close" })));

      expect(screen.queryByText("Secret key for dana.k@example.com")).not.toBeInTheDocument();
      expect(isKeyInDom()).toBe(false);
      expect(JSON.stringify(store.getState())).not.toContain(KEY);
    });
  });

  describe("for an account renamed before its sign-in was stored", () => {
    const renamedAccount = () => ({ ...account, label: "Main", signInIdentity: undefined });

    it("names the account in the shared summary tile: avatar, name, sign-in, address", async () => {
      const renamed = { ...account, label: "Main" };
      await renderInModal(<SocialKeyBackupModal account={renamed} />, store);

      const summary = within(screen.getByTestId("account-summary"));
      expect(summary.getByTestId("account-avatar")).toBeInTheDocument();
      expect(summary.getByTestId("provider-badge")).toBeInTheDocument();
      expect(summary.getByTestId("account-name")).toHaveTextContent("Main");
      expect(summary.getByTestId("account-description")).toHaveTextContent(
        "Google · dana.k@example.com"
      );
      expect(summary.getByTestId("account-summary-address")).toHaveTextContent(
        formatPkh(account.address.pkh)
      );
      expect(summary.queryByTestId("account-summary-balance")).not.toBeInTheDocument();
    });

    it("does not guess which account to choose", async () => {
      await renderInModal(<SocialKeyBackupModal account={renamedAccount()} />, store);

      expect(
        screen.getByText(
          "A Google window opens. Choose the Google account that opened this wallet."
        )
      ).toBeVisible();
    });

    it("records who signed in once the sign-in opens this account, and nothing else", async () => {
      const user = userEvent.setup();
      store = makeStore();
      addTestAccount(store, renamedAccount());
      await renderInModal(<SocialKeyBackupModal account={renamedAccount()} />, store);

      await act(() => user.click(continueButton()));
      await screen.findByText("Secret key for Main");

      expect(store.getState().accounts.items).toEqual([
        { ...renamedAccount(), signInIdentity: "dana.k@example.com" },
      ]);
      expect(JSON.stringify(store.getState())).not.toContain(KEY);
    });

    it("records nothing when the sign-in opens another account", async () => {
      const user = userEvent.setup();
      store = makeStore();
      addTestAccount(store, renamedAccount());
      signInReturns(Promise.resolve(credentials(OTHER_KEY, "other@example.com")));
      await renderInModal(<SocialKeyBackupModal account={renamedAccount()} />, store);

      await act(() => user.click(continueButton()));
      await screen.findByRole("heading", { name: "That's a different Google account" });

      expect(store.getState().accounts.items).toEqual([renamedAccount()]);
    });
  });

  describe("when the sign-in does not open this account", () => {
    it("explains the mismatch, never shows a key and lets the user try again", async () => {
      const user = userEvent.setup();
      signInReturns(Promise.resolve(credentials(OTHER_KEY, "other@example.com")));
      await renderFlow();

      await act(() => user.click(continueButton()));

      const heading = await screen.findByRole("heading", {
        name: "That's a different Google account",
      });
      expect(heading).toHaveFocus();
      expect(
        screen.getByText(
          "You signed in as other@example.com. This account was opened with dana.k@example.com, so its key stays hidden.",
          { exact: false }
        )
      ).toBeVisible();
      expect(screen.getByText(/Nothing was changed in your wallet\./)).toBeVisible();
      expect(isKeyInDom(OTHER_KEY)).toBe(false);
      expect(isKeyInDom()).toBe(false);
      expect(screen.queryByText("Secret key for dana.k@example.com")).not.toBeInTheDocument();

      signInReturns(Promise.resolve(credentials(KEY)));
      await act(() => user.click(screen.getByRole("button", { name: "Try again with Google" })));

      await screen.findByText("Secret key for dana.k@example.com");
      expect(JSON.stringify(store.getState())).not.toContain(OTHER_KEY);
    });
  });

  describe("when the sign-in fails", () => {
    it.each([
      [
        "closed",
        new Error("user closed popup"),
        "Google sign-in was closed. Try again when you're ready.",
      ],
      [
        "blocked",
        new Error("popup blocked"),
        "Your browser blocked the Google window. Allow pop-ups for Maroni, then try again.",
      ],
      [
        "fails",
        new Error("network down"),
        "Google sign-in didn't finish. Try again when you're ready.",
      ],
    ])("returns to the intro with a plain message when it is %s", async (_, error, message) => {
      const user = userEvent.setup();
      signInReturns(() => Promise.reject(error));
      await renderFlow();

      await act(() => user.click(continueButton()));

      await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(message));
      expect(continueButton()).toHaveFocus();
      // Nothing is reported or stored: provider errors can carry payloads.
      expect(mockToast).not.toHaveBeenCalled();
      expect(store.getState().errors).toEqual([]);

      signInReturns(Promise.resolve(credentials(KEY)));
      await act(() => user.click(continueButton()));
      await screen.findByText("Secret key for dana.k@example.com");
    });

    it("gives a slow sign-in two minutes, then says it did not finish in time", async () => {
      signInReturns(new Promise(() => {}));
      await renderFlow();
      vi.useFakeTimers();

      fireEvent.click(continueButton());
      await act(async () => {
        await vi.advanceTimersByTimeAsync(SIGN_IN_TIMEOUT_MS - 1);
      });
      expect(screen.getByText("Checking your sign-in")).toBeVisible();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });

      expect(SIGN_IN_TIMEOUT_MS).toBe(120_000);
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Google sign-in didn't finish in time. If no Google window opened, allow pop-ups for Maroni, then try again."
      );
      expect(screen.queryByText(/Your browser blocked the Google window/)).not.toBeInTheDocument();
    });
  });

  describe("while the sign-in is running", () => {
    it("explains where to finish and lets the user cancel; a late result is ignored", async () => {
      const user = userEvent.setup();
      let finish: (value: ReturnType<typeof credentials>) => void = () => {};
      signInReturns(new Promise(resolve => (finish = resolve)));
      await renderFlow();

      await act(() => user.click(continueButton()));
      expect(
        screen.getByText(
          "Finish in the Google window. Don't see one? Your browser may have blocked it."
        )
      ).toBeVisible();

      await act(() => user.click(screen.getByRole("button", { name: "Cancel" })));

      expect(screen.getByText("Keep a copy that doesn't depend on Google")).toBeVisible();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(continueButton()).toHaveFocus();

      await act(async () => {
        finish(credentials(KEY));
        await Promise.resolve();
      });
      // Give the ignored result time to be derived and dropped.
      await act(async () => {
        await getPublicKeyPairFromSk(KEY);
      });

      expect(screen.queryByText("Secret key for dana.k@example.com")).not.toBeInTheDocument();
      expect(screen.getByText("Keep a copy that doesn't depend on Google")).toBeVisible();
      expect(isKeyInDom()).toBe(false);
      expect(JSON.stringify(store.getState())).not.toContain(KEY);
    });
  });

  describe("when the wallet session ends", () => {
    it("drops a revealed key and returns to the intro", async () => {
      const user = userEvent.setup();
      store.dispatch(accountsActions.setCurrent(account.address.pkh));
      await signInAndReveal();
      await act(() => user.click(screen.getByRole("button", { name: /Reveal key/ })));
      expect(isKeyInDom()).toBe(true);

      act(() => {
        store.dispatch(accountsActions.setCurrent(undefined));
      });

      expect(isKeyInDom()).toBe(false);
      expect(screen.queryByText("Secret key for dana.k@example.com")).not.toBeInTheDocument();
      expect(screen.getByText("Keep a copy that doesn't depend on Google")).toBeVisible();
      expect(store.getState().accounts.items[0]).not.toHaveProperty("backedUpAt");
    });
  });
});
