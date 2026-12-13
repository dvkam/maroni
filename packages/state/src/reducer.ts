import { hydrateAction } from "./persistence/hydrate";
import { wcSlice } from "./slices";
import { accountsSlice, keepStorageKey } from "./slices/accounts/accounts";
import { type ActionLike } from "./slices/actionCreator";
import { announcementSlice } from "./slices/announcement";
import { batchesSlice } from "./slices/batches";
import { batchTemplatesSlice } from "./slices/batchTemplates";
import { beaconSlice } from "./slices/beacon";
import { contactsSlice } from "./slices/contacts";
import { errorsSlice } from "./slices/errors";
import { multisigsSlice } from "./slices/multisigs";
import { networksSlice } from "./slices/networks";
import { sessionSlice } from "./slices/session";

export type RootState = {
  accounts: ReturnType<typeof accountsSlice.reducer>;
  announcement: ReturnType<typeof announcementSlice.reducer>;
  batches: ReturnType<typeof batchesSlice.reducer>;
  batchTemplates: ReturnType<typeof batchTemplatesSlice.reducer>;
  beacon: ReturnType<typeof beaconSlice.reducer>;
  walletconnect: ReturnType<typeof wcSlice.reducer>;
  contacts: ReturnType<typeof contactsSlice.reducer>;
  errors: ReturnType<typeof errorsSlice.reducer>;
  multisigs: ReturnType<typeof multisigsSlice.reducer>;
  networks: ReturnType<typeof networksSlice.reducer>;
  session: ReturnType<typeof sessionSlice.reducer>;
};

const SLICE_NAMES = [
  "accounts",
  "announcement",
  "batches",
  "batchTemplates",
  "beacon",
  "walletconnect",
  "contacts",
  "errors",
  "multisigs",
  "networks",
  "session",
] as const satisfies readonly (keyof RootState)[];

// Hands the action to every slice. With no state yet, each slice starts from its initial state.
const reduceSlices = (state: RootState | undefined, action: ActionLike): RootState => {
  const next: RootState = {
    accounts: accountsSlice.reducer(state?.accounts, action),
    announcement: announcementSlice.reducer(state?.announcement, action),
    batches: batchesSlice.reducer(state?.batches, action),
    batchTemplates: batchTemplatesSlice.reducer(state?.batchTemplates, action),
    beacon: beaconSlice.reducer(state?.beacon, action),
    walletconnect: wcSlice.reducer(state?.walletconnect, action),
    contacts: contactsSlice.reducer(state?.contacts, action),
    errors: errorsSlice.reducer(state?.errors, action),
    multisigs: multisigsSlice.reducer(state?.multisigs, action),
    networks: networksSlice.reducer(state?.networks, action),
    session: sessionSlice.reducer(state?.session, action),
  };
  // The same object comes back when no slice changed, so that nothing counts as a change.
  if (state !== undefined && SLICE_NAMES.every(slice => next[slice] === state[slice])) {
    return state;
  }
  return next;
};

export const makeReducer =
  () =>
  (state: RootState | undefined, action: ActionLike): RootState => {
    if (action.type !== "RESET_ALL") {
      return reduceSlices(state, action);
    }
    const reset = reduceSlices(undefined, action);
    // The desktop wallet's wrapped key outlives a reset (see `keepStorageKey`).
    const accounts = keepStorageKey(state?.accounts, reset.accounts);
    return accounts === reset.accounts ? reset : { ...reset, accounts };
  };

// What the store without a login step (desktop, mobile) keeps in storage, in the plain
// layout desktop v2.3.8 shipped: every slice except the accounts in one record and the
// accounts in their own. errors holds raw error messages and response bodies and session is
// per run, so both stay in memory, as does the accounts password.
export const PERSISTED_ROOT_SLICES = [
  "announcement",
  "batches",
  "batchTemplates",
  "beacon",
  "walletconnect",
  "contacts",
  "multisigs",
  "networks",
] as const;
// The web client keeps the same slices except the announcement, which it fetches on every
// start.
export const WEB_PERSISTED_ROOT_SLICES = PERSISTED_ROOT_SLICES.filter(
  slice => slice !== "announcement"
);
export const ACCOUNTS_FIELDS_KEPT_IN_MEMORY = ["password"] as const;

const without = (values: Readonly<Record<string, unknown>>, omitted: readonly string[]) =>
  Object.fromEntries(Object.entries(values).filter(([key]) => !omitted.includes(key)));

const isPersistedRootSlice = (slice: string): slice is (typeof PERSISTED_ROOT_SLICES)[number] =>
  PERSISTED_ROOT_SLICES.some(persisted => persisted === slice);

// The reducer of a store that a persistor fills from storage (see persistence/persistor.ts).
export const makePersistedReducer = () => {
  const appReducer = makeReducer();
  type AppState = RootState;

  return (state: AppState | undefined, action: ActionLike): AppState => {
    if (state !== undefined && hydrateAction.match(action)) {
      // Stored values replace whole slices.
      const storedSlices = Object.fromEntries(
        Object.entries(action.payload.root).filter(([slice]) => isPersistedRootSlice(slice))
      );
      const hydrated: Record<string, unknown> = {
        ...state,
        ...storedSlices,
        accounts: {
          ...state.accounts,
          ...without(action.payload.accounts, ACCOUNTS_FIELDS_KEPT_IN_MEMORY),
        },
      };
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- stored state was written by this reducer and brought to the current version by the migrations; its shape cannot be proven statically
      return hydrated as AppState;
    }
    return appReducer(state, action);
  };
};
