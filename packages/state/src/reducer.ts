import { type Action, combineReducers } from "@reduxjs/toolkit";

import { hydrateAction } from "./persistence/hydrate";
import { wcSlice } from "./slices";
import { accountsSlice } from "./slices/accounts/accounts";
import { announcementSlice } from "./slices/announcement";
import { batchesSlice } from "./slices/batches";
import { beaconSlice } from "./slices/beacon";
import { contactsSlice } from "./slices/contacts";
import { errorsSlice } from "./slices/errors";
import { multisigsSlice } from "./slices/multisigs";
import { networksSlice } from "./slices/networks";
import { sessionSlice } from "./slices/session";

export const makeReducer = () => {
  const appReducer = combineReducers({
    accounts: accountsSlice.reducer,
    announcement: announcementSlice.reducer,
    batches: batchesSlice.reducer,
    beacon: beaconSlice.reducer,
    walletconnect: wcSlice.reducer,
    contacts: contactsSlice.reducer,
    errors: errorsSlice.reducer,
    multisigs: multisigsSlice.reducer,
    networks: networksSlice.reducer,
    session: sessionSlice.reducer,
  });

  return (state: Parameters<typeof appReducer>[0], action: Action) => {
    if (action.type === "RESET_ALL") {
      state = undefined;
    }
    return appReducer(state, action);
  };
};

// What the store without a login step (desktop, mobile) keeps in storage, in the plain
// layout desktop v2.3.8 shipped: every slice except the accounts in one record and the
// accounts in their own. errors holds raw error messages and response bodies and session is
// per run, so both stay in memory, as does the accounts password.
export const PERSISTED_ROOT_SLICES = [
  "announcement",
  "batches",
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
  type AppState = ReturnType<typeof appReducer>;

  return (state: AppState | undefined, action: Action): AppState => {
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
