const mocks = vi.hoisted(() => ({
  flush: vi.fn<() => Promise<void>>(),
  unlock: vi.fn<() => Promise<{ nonce: string; wrappedNonce: string }>>(),
  initialize: vi.fn(),
  dispatch: vi.fn(),
}));
vi.mock("@maroni/components", () => ({ retryAccountSave: (save: () => Promise<void>) => save() }));
vi.mock("@maroni/state", () => ({
  NONCE_NAME: "user_requirements_nonce",
  WRAPPED_NONCE_KEY: "maroni:nonce:v1",
  PASSWORD_CHANGE_KEY: "password-change",
  makeStore: () => ({ dispatch: mocks.dispatch }),
  accountsActions: { setDefaultAccount: vi.fn() },
  unlockOrCreateUserNonceWithWrap: mocks.unlock,
  initializePersistence: mocks.initialize,
  watchStoredSecrets: () => () => {},
  readStoredAccountsRecord: vi.fn(),
  describeSecretsChange: vi.fn(),
}));
vi.mock("./sessionExpiry", () => ({ startTabSession: () => true, stopWithSession: vi.fn() }));
vi.mock("./lockWallet", () => ({ lockChangedTab: vi.fn() }));
vi.unmock("./persistor");

const WRAP = "maroni:nonce:v1";
const ACCOUNTS = "maroni:persist:v1:accounts";
const NONCE = "user_requirements_nonce";
const verified = "verified encrypted wrapper";

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  mocks.dispatch.mockClear();
  mocks.flush.mockReset().mockImplementation(() => {
    localStorage.setItem(ACCOUNTS, "saved accounts");
    return Promise.resolve();
  });
  mocks.unlock.mockReset().mockResolvedValue({ nonce: "nonce", wrappedNonce: verified });
  mocks.initialize.mockReset().mockReturnValue({
    persistor: {
      flush: mocks.flush,
      pause: vi.fn(),
      getState: () => ({ superseded: false }),
    },
  });
});

const setup = async () => {
  localStorage.setItem(WRAP, verified);
  const wallet = await import("./store");
  await wallet.setupPersistence("synthetic seed");
  return wallet;
};

it("restores the same reused wrapper before confirming a first account save", async () => {
  const wallet = await setup();
  // The tab that created this wrapper leaves before either tab has saved accounts.
  localStorage.removeItem(WRAP);
  await wallet.confirmAccountSave();
  expect(localStorage.getItem(WRAP)).toBe(verified);
  expect(mocks.flush).toHaveBeenCalledExactlyOnceWith({ requireAccounts: true });
});

it("keeps a failed retry pending when restoration is silently dropped, then recovers", async () => {
  const wallet = await setup();
  localStorage.removeItem(WRAP);
  const setItem = vi.spyOn(localStorage, "setItem");
  const original = setItem.getMockImplementation();
  setItem.mockImplementation((key, value) => {
    if (key !== WRAP) {
      original?.(key, value);
    }
  });
  try {
    await expect(wallet.confirmAccountSave()).rejects.toThrow("wallet could not be saved");
    expect(mocks.flush).not.toHaveBeenCalled();
  } finally {
    if (original) {
      setItem.mockImplementation(original);
    } else {
      setItem.mockRestore();
    }
  }
  await wallet.confirmAccountSave();
  expect(localStorage.getItem(WRAP)).toBe(verified);
});

it.each([ACCOUNTS, "persist:accounts", NONCE])(
  "does not restore over data another tab placed in %s",
  async key => {
    const wallet = await setup();
    localStorage.removeItem(WRAP);
    localStorage.setItem(key, "another wallet's data");
    await expect(wallet.confirmAccountSave()).rejects.toThrow("wallet could not be saved");
    expect(localStorage.getItem(WRAP)).toBeNull();
    expect(localStorage.getItem(key)).toBe("another wallet's data");
    expect(mocks.flush).not.toHaveBeenCalled();
  }
);

it("never overwrites a wrapper another tab replaced", async () => {
  const wallet = await setup();
  localStorage.setItem(WRAP, "another wallet's wrapper");
  await expect(wallet.confirmAccountSave()).rejects.toThrow("wallet could not be saved");
  expect(localStorage.getItem(WRAP)).toBe("another wallet's wrapper");
  expect(mocks.flush).not.toHaveBeenCalled();
});

it("keeps a replacement wrapper observed during the recovery checks", async () => {
  const wallet = await setup();
  localStorage.removeItem(WRAP);
  const getItem = vi.spyOn(localStorage, "getItem");
  const original = getItem.getMockImplementation();
  let replaced = false;
  getItem.mockImplementation(key => {
    if (key === ACCOUNTS && !replaced) {
      replaced = true;
      localStorage.setItem(WRAP, "replacement wrapper");
    }
    return original?.(key) ?? null;
  });
  try {
    await expect(wallet.confirmAccountSave()).rejects.toThrow("wallet could not be saved");
    expect(localStorage.getItem(WRAP)).toBe("replacement wrapper");
    expect(mocks.flush).not.toHaveBeenCalled();
  } finally {
    if (original) {
      getItem.mockImplementation(original);
    } else {
      getItem.mockRestore();
    }
  }
});

it("discards a restored orphan when its recovering tab leaves without saving", async () => {
  const wallet = await setup();
  localStorage.removeItem(WRAP);
  mocks.flush.mockRejectedValueOnce(new Error("Accounts write failed"));
  await expect(wallet.confirmAccountSave()).rejects.toThrow("Accounts write failed");
  expect(localStorage.getItem(WRAP)).toBe(verified);
  const reload = vi.fn();
  vi.stubGlobal("window", { location: { reload } });
  try {
    wallet.leaveUnsavedAccount();
    expect(localStorage.getItem(WRAP)).toBeNull();
    expect(reload).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("checks the wrapper again after saving", async () => {
  const wallet = await setup();
  mocks.flush.mockImplementationOnce(() => {
    localStorage.setItem(ACCOUNTS, "saved accounts");
    localStorage.removeItem(WRAP);
    return Promise.resolve();
  });
  await expect(wallet.confirmAccountSave()).rejects.toThrow("wallet could not be saved");
  expect(localStorage.getItem(WRAP)).toBeNull();
});

it("does not recreate a wallet removed during the save", async () => {
  const wallet = await setup();
  mocks.flush.mockImplementationOnce(() => {
    localStorage.removeItem(ACCOUNTS);
    localStorage.removeItem(WRAP);
    return Promise.resolve();
  });
  await expect(wallet.confirmAccountSave()).rejects.toThrow("wallet could not be saved");
  expect(localStorage.getItem(WRAP)).toBeNull();
});

it("rejects a wrapper replaced after unlock and clears the attempted session nonce", async () => {
  localStorage.setItem(WRAP, "unrelated wrapper");
  sessionStorage.setItem(NONCE, "attempted session nonce");
  const wallet = await import("./store");
  await expect(wallet.setupPersistence("synthetic seed")).rejects.toThrow(
    "wallet could not be saved"
  );
  expect(mocks.initialize).not.toHaveBeenCalled();
  expect(sessionStorage.getItem(NONCE)).toBeNull();
  expect(localStorage.getItem(WRAP)).toBe("unrelated wrapper");
});

it("clears failed account state even when session storage refuses cleanup", async () => {
  localStorage.setItem(WRAP, "unrelated wrapper");
  const removeItem = vi.spyOn(sessionStorage, "removeItem").mockImplementation(() => {
    throw new DOMException("Storage is unavailable.", "SecurityError");
  });
  try {
    const wallet = await import("./store");
    await expect(wallet.setupPersistence("synthetic seed")).rejects.toThrow(
      "wallet could not be saved"
    );
    expect(mocks.dispatch).toHaveBeenCalledWith({ type: "RESET_ALL" });
    expect(mocks.initialize).not.toHaveBeenCalled();
  } finally {
    removeItem.mockRestore();
  }
});

it("allows additional accounts after the first save and a normal nonce rewrap", async () => {
  const wallet = await setup();
  await wallet.confirmAccountSave();
  localStorage.setItem(WRAP, "same nonce wrapped after a password change");
  await wallet.confirmAccountSave();
  expect(mocks.flush).toHaveBeenCalledTimes(2);
});

it("allows additional accounts in a normally unlocked wallet", async () => {
  localStorage.setItem(ACCOUNTS, "existing accounts");
  const wallet = await import("./store");
  wallet.openUnlockedWallet("nonce");
  await wallet.setupPersistence("synthetic seed");
  await wallet.confirmAccountSave();
  expect(mocks.unlock).not.toHaveBeenCalled();
  expect(mocks.flush).toHaveBeenCalledExactlyOnceWith({ requireAccounts: true });
});
