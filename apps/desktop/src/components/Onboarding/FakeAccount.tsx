/* istanbul ignore file */
import { useAppForm } from "@maroni/components";
import { Button, FormControl, FormLabel } from "@maroni/components/ui";
import { RpcClient } from "@taquito/rpc";
import type { IDP } from "@maroni/social-auth";
import { useRestoreLedger, useRestoreSocial } from "@maroni/state";
import {
  GHOSTNET,
  defaultDerivationPathTemplate,
  makeDerivationPath,
  parseImplicitPkh,
} from "@maroni/tezos";
import { CustomError } from "@maroni/utils";

import { ModalContentWrapper } from "./ModalContentWrapper";
import { WalletPlusIcon } from "../../assets/icons";
import { FormFieldControl, FormTextInput, validateRequired } from "../FormFields";

const validatePkh = validateRequired("Address is required");
const validateName = validateRequired("Name is required");

export const FakeAccount = ({ onClose }: { onClose: () => void }) => {
  const restoreLedger = useRestoreLedger();
  const restoreSocial = useRestoreSocial();

  const onSubmit = async ({ pkh, name, idp }: { pkh: string; name: string; idp: string }) => {
    if (idp.length > 0) {
      if (!["google", "facebook", "twitter", "reddit", "email"].includes(idp)) {
        throw new CustomError("Invalid IDP");
      }
    }
    const rpc = new RpcClient(GHOSTNET.rpcUrl);
    const managerKey = await rpc.getManagerKey(pkh);
    const pk = typeof managerKey === "string" ? managerKey : managerKey.key;

    if (idp) {
      restoreSocial(pk, pkh, name, idp as IDP);
    } else {
      restoreLedger({
        type: "ledger",
        derivationPathTemplate: defaultDerivationPathTemplate,
        derivationPath: makeDerivationPath(defaultDerivationPathTemplate, 0),
        pk,
        address: parseImplicitPkh(pkh),
        label: name,
        curve: "ed25519",
      });
    }
    onClose();
  };

  const form = useAppForm({
    defaultValues: { pkh: "", name: "", idp: "" },
    onSubmit: async ({ value }) => {
      await onSubmit(value);
    },
  });

  return (
    <ModalContentWrapper icon=<WalletPlusIcon /> title="Add a Fake Account">
      <form.AppForm>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
          style={{ width: "100%" }}
        >
          <form.AppField
            name="pkh"
            validators={{
              onMount: validatePkh,
              onChange: validatePkh,
            }}
          >
            {() => (
              <FormFieldControl>
                <FormLabel>Address</FormLabel>
                <FormTextInput autoComplete="off" placeholder="Please enter the account address" />
              </FormFieldControl>
            )}
          </form.AppField>
          <form.AppField
            name="name"
            validators={{
              onMount: validateName,
              onChange: validateName,
            }}
          >
            {() => (
              <FormFieldControl marginTop="12px">
                <FormLabel>Name</FormLabel>
                <FormTextInput autoComplete="off" placeholder="Please enter the account name" />
              </FormFieldControl>
            )}
          </form.AppField>
          <form.AppField name="idp">
            {() => (
              <FormControl marginTop="12px">
                <FormLabel>IDP (For a social account)</FormLabel>
                <FormTextInput autoComplete="off" placeholder="Please enter the IDP" />
              </FormControl>
            )}
          </form.AppField>
          <Button width="100%" marginTop="12px" size="lg" type="submit">
            Add account
          </Button>
        </form>
      </form.AppForm>
    </ModalContentWrapper>
  );
};
