import { type StoredContactInfo } from "@maroni/core";

import { type ActionLike, createEmptyAction, createPayloadAction } from "./actionCreator";

type State = Record<string, StoredContactInfo>;

export const contactsInitialState: State = {};

export const contactsActions = {
  reset: createEmptyAction("contacts/reset"),
  // Make sure to check that
  // - pkh is not used in accounts and other contacts
  // - the name is unique across all accounts and contacts
  upsert: createPayloadAction<StoredContactInfo>("contacts/upsert"),
  rename: createPayloadAction<Pick<StoredContactInfo, "name" | "pkh">>("contacts/rename"),
  remove: createPayloadAction<string>("contacts/remove"),
};

const contactsReducer = (state: State = contactsInitialState, action: ActionLike): State => {
  if (contactsActions.reset.match(action)) {
    return contactsInitialState;
  }

  if (contactsActions.upsert.match(action)) {
    return {
      ...state,
      [action.payload.pkh]: action.payload,
    };
  }

  if (contactsActions.rename.match(action)) {
    const contact = state[action.payload.pkh];
    if (!contact) {
      return state;
    }
    return {
      ...state,
      [action.payload.pkh]: {
        ...contact,
        name: action.payload.name,
      },
    };
  }

  if (contactsActions.remove.match(action)) {
    if (!(action.payload in state)) {
      return state;
    }
    const { [action.payload]: _removed, ...rest } = state;
    return rest;
  }

  return state;
};

export const contactsSlice = {
  name: "contacts" as const,
  reducer: contactsReducer,
  actions: contactsActions,
};
