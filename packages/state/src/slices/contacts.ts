import { createSlice } from "@reduxjs/toolkit";
import { type StoredContactInfo } from "@maroni/core";

type State = Record<string, StoredContactInfo>;

export const contactsInitialState: State = {};

export const contactsSlice = createSlice({
  name: "contacts",
  initialState: contactsInitialState,
  reducers: {
    reset: () => contactsInitialState,
    // Make sure to check that
    // - pkh is not used in accounts and other contacts
    // - the name is unique across all accounts and contacts
    upsert: (state, { payload }: { payload: StoredContactInfo }) => {
      state[payload.pkh] = payload;
    },
    rename: (state, { payload }: { payload: Pick<StoredContactInfo, "name" | "pkh"> }) => {
      const contact = state[payload.pkh];
      if (contact) {
        contact.name = payload.name;
      }
    },
    remove: (state, { payload }: { payload: string }) => {
      delete state[payload];
    },
  },
});

export const contactsActions = contactsSlice.actions;
