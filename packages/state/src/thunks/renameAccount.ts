import { type Action, type ThunkAction } from "@reduxjs/toolkit";
import { type Account } from "@maroni/core";

import { accountsActions, multisigsActions } from "../slices";
import { type RootState } from "../store";

export const renameAccount =
  (account: Account, newName: string): ThunkAction<void, RootState, unknown, Action> =>
  (dispatch, getState) => {
    const { accounts, multisigs, contacts } = getState();

    const isMultisig = account.type === "multisig";

    const accountNames = accounts.items.map(account => account.label);
    const multisigNames = Object.values(multisigs.labelsMap);
    const contactNames = Object.values(contacts).map(contact => contact.name);

    if ([accountNames, multisigNames, contactNames].flat().includes(newName)) {
      return;
    }

    if (isMultisig) {
      dispatch(multisigsActions.setName({ newName, account }));
    } else {
      dispatch(accountsActions.renameAccount({ newName, account }));
    }
  };
