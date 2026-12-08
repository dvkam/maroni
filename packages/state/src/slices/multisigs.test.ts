import { mockMultisigAccount } from "@maroni/core";
import { mockContractAddress } from "@maroni/tezos";

import { multisigsActions } from "./multisigs";
import { type MaroniStore, makeStore } from "../store";

let store: MaroniStore;
beforeEach(() => {
  store = makeStore();
});

describe("Multisig reducer", () => {
  describe("default values", () => {
    it("store should initialize with empty state", () => {
      expect(store.getState().multisigs).toEqual({
        labelsMap: {},
      });
    });
  });

  describe("setName", () => {
    it("should update the label in labelsMap", () => {
      const account = mockMultisigAccount(0);
      store.dispatch(
        multisigsActions.setName({
          newName: "new name",
          account,
        })
      );

      expect(store.getState().multisigs.labelsMap).toEqual({
        [account.address.pkh]: "new name",
      });
    });
  });

  describe("addMultisigLabel", () => {
    it("sets the multisig label", () => {
      const { pkh } = mockContractAddress(0);
      store.dispatch(multisigsActions.addMultisigLabel({ pkh, label: "test label" }));

      expect(store.getState().multisigs.labelsMap).toEqual({ [pkh]: "test label" });
    });
  });

  describe("removeMultisigsData", () => {
    it("removes labels for specified addresses", () => {
      store.dispatch(
        multisigsActions.addMultisigLabel({ pkh: mockContractAddress(0).pkh, label: "Multisig 0" })
      );
      store.dispatch(
        multisigsActions.addMultisigLabel({ pkh: mockContractAddress(1).pkh, label: "Multisig 1" })
      );

      store.dispatch(
        multisigsActions.removeMultisigsData([
          mockContractAddress(0).pkh,
          mockContractAddress(2).pkh,
        ])
      );

      expect(store.getState().multisigs.labelsMap).toEqual({
        [mockContractAddress(1).pkh]: "Multisig 1",
      });
    });
  });
});
