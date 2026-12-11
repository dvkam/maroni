import { mockMnemonicAccount } from "@maroni/core";
import { act, render, renderHook, screen } from "@testing-library/react";
import { type PropsWithChildren } from "react";

import { useAppDispatch } from "./hooks/useAppDispatch";
import { useAppSelector } from "./hooks/useAppSelector";
import { accountsActions } from "./slices/accounts/accounts";
import { contactsActions, contactsSlice } from "./slices/contacts";
import { type MaroniStore, type MaroniThunk, makeStore } from "./store";
import { MaroniStoreProvider } from "./storeContext";

const contact = { name: "Alice", pkh: "tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h", network: "mainnet" };

const withStore =
  (store: MaroniStore) =>
  ({ children }: PropsWithChildren) => (
    <MaroniStoreProvider store={store}>{children}</MaroniStoreProvider>
  );

const addAndCount = (): MaroniThunk<Promise<number>> => async (dispatch, getState) => {
  dispatch(contactsActions.upsert(contact));
  await Promise.resolve();
  return Object.keys(getState().contacts).length;
};

const sameNames = (a: string[], b: string[]) =>
  a.length === b.length && a.every((name, index) => name === b[index]);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the store", () => {
  it("starts from the slices' initial state and applies actions through their reducers", () => {
    const store = makeStore();
    expect(store.getState().contacts).toEqual({});
    expect(store.get()).toBe(store.getState());

    const action = contactsActions.upsert(contact);
    expect(store.dispatch(action)).toBe(action);

    expect(store.getState().contacts).toEqual({ [contact.pkh]: contact });
  });

  it("keeps the same state object when an action changes nothing", () => {
    const store = makeStore();
    const before = store.getState();
    const listener = vi.fn<() => void>();
    store.subscribe(listener);

    store.dispatch({ type: "an action no slice knows" });

    expect(store.getState()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
  });

  it("notifies subscribers of each change until they unsubscribe", () => {
    const store = makeStore();
    const listener = vi.fn<(state: ReturnType<MaroniStore["getState"]>) => void>();
    const subscription = store.subscribe(listener);

    store.dispatch(contactsActions.upsert(contact));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenLastCalledWith(store.getState());

    store.dispatch(contactsActions.rename({ pkh: contact.pkh, name: "Bob" }));
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith(store.getState());

    subscription.unsubscribe();
    store.dispatch(contactsActions.remove(contact.pkh));
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("runs a thunk with dispatch and the current state and returns its result", async () => {
    const store = makeStore();

    expect(store.dispatch((_dispatch, getState) => Object.keys(getState().contacts).length)).toBe(
      0
    );
    await expect(store.dispatch(addAndCount())).resolves.toBe(1);
  });

  it("keeps the state and tells nobody when a reducer throws", () => {
    const store = makeStore();
    const before = store.getState();
    const listener = vi.fn<() => void>();
    store.subscribe(listener);
    vi.spyOn(contactsSlice, "reducer").mockImplementationOnce(() => {
      throw new Error("reducer failed");
    });

    expect(() => store.dispatch(contactsActions.upsert(contact))).toThrow("reducer failed");

    expect(store.getState()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    store.dispatch(contactsActions.upsert(contact));
    expect(store.getState().contacts).toEqual({ [contact.pkh]: contact });
  });

  it("refuses a dispatch from inside a reducer", () => {
    const store = makeStore();
    vi.spyOn(contactsSlice, "reducer").mockImplementationOnce((state = {}) => {
      store.dispatch(accountsActions.addAccount(mockMnemonicAccount(0)));
      return state;
    });

    expect(() => store.dispatch(contactsActions.upsert(contact))).toThrow(
      "Reducers may not dispatch actions."
    );

    expect(store.getState().accounts.items).toEqual([]);
    store.dispatch(contactsActions.upsert(contact));
    expect(store.getState().contacts).toEqual({ [contact.pkh]: contact });
  });

  it("resets every slice on RESET_ALL", () => {
    const store = makeStore();
    store.dispatch(accountsActions.addAccount(mockMnemonicAccount(0)));
    store.dispatch(contactsActions.upsert(contact));

    store.dispatch({ type: "RESET_ALL" });

    expect(store.getState()).toEqual(makeStore().getState());
  });

  it("freezes the state outside production, so it cannot be changed in place", () => {
    const store = makeStore();
    store.dispatch(contactsActions.upsert(contact));

    expect(Object.isFrozen(store.getState())).toBe(true);
    expect(() => {
      Reflect.set(store.getState().contacts, "tz1other", contact);
    }).not.toThrow();
    expect(store.getState().contacts).not.toHaveProperty("tz1other");
  });
});

describe("the store hooks", () => {
  it("re-render a component only when what it selected changed", () => {
    const store = makeStore();
    const renders = vi.fn<() => void>();
    const ContactCount = () => {
      renders();
      return <p>{Object.keys(useAppSelector(state => state.contacts)).length} contacts</p>;
    };
    render(<ContactCount />, { wrapper: withStore(store) });
    expect(screen.queryByText("0 contacts")).not.toBeNull();
    renders.mockClear();

    act(() => {
      store.dispatch(accountsActions.addAccount(mockMnemonicAccount(0)));
    });
    expect(renders).not.toHaveBeenCalled();

    act(() => {
      store.dispatch(contactsActions.upsert(contact));
    });
    expect(screen.queryByText("1 contacts")).not.toBeNull();
  });

  it("accept a comparison for selectors that build a new value each time", () => {
    const store = makeStore();
    const renders = vi.fn<() => void>();
    const ContactNames = () => {
      renders();
      const names = useAppSelector(
        state => Object.values(state.contacts).map(({ name }) => name),
        sameNames
      );
      return <p>{names.join(", ") || "nobody"}</p>;
    };
    render(<ContactNames />, { wrapper: withStore(store) });
    renders.mockClear();

    act(() => {
      store.dispatch(accountsActions.addAccount(mockMnemonicAccount(0)));
    });
    expect(renders).not.toHaveBeenCalled();

    act(() => {
      store.dispatch(contactsActions.upsert(contact));
    });
    expect(screen.queryByText("Alice")).not.toBeNull();
  });

  it("hand out the store's own dispatch", () => {
    const store = makeStore();
    const { result } = renderHook(() => useAppDispatch(), { wrapper: withStore(store) });

    expect(result.current).toBe(store.dispatch);
  });

  it("fail with a clear message outside a provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() => renderHook(() => useAppDispatch())).toThrow(
      "No store found. Wrap the component tree in a MaroniStoreProvider."
    );
  });
});
