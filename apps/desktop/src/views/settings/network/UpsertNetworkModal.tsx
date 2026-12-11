import {
  FormSubmitButton,
  NetworkSaveNotice,
  getNetworkValidationScheme,
  useAppForm,
  useDynamicModalContext,
  useSaveNetwork,
} from "@maroni/components";
import {
  FormLabel,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from "@maroni/components/ui";
import { useAvailableNetworks } from "@maroni/state";
import { type Network } from "@maroni/tezos";
import { z } from "zod";

import { FieldErrorMessage, FormFieldControl, FormTextInput } from "../../../components/FormFields";

type NetworkFormValues = {
  name: string;
  rpcUrl: string;
  tzktApiUrl: string;
  tzktExplorerUrl: string;
  buyTezUrl: string;
};

const removeTrailingSlashes = (url: string) => url.replace(/\/+$/g, "");

const sanitizeNetwork = (value: NetworkFormValues): NetworkFormValues => ({
  name: removeTrailingSlashes(value.name),
  rpcUrl: removeTrailingSlashes(value.rpcUrl),
  tzktApiUrl: removeTrailingSlashes(value.tzktApiUrl),
  tzktExplorerUrl: removeTrailingSlashes(value.tzktExplorerUrl),
  buyTezUrl: value.buyTezUrl,
});

const rawNetworkFormSchema = z.object({
  name: z.string(),
  rpcUrl: z.string(),
  tzktApiUrl: z.string(),
  tzktExplorerUrl: z.string(),
  buyTezUrl: z.string(),
});

export const UpsertNetworkModal = ({ network }: { network?: Network }) => {
  const mode = network ? "edit" : "create";

  const { onClose } = useDynamicModalContext();
  const { saveNetwork, problem } = useSaveNetwork(network, onClose);
  const availableNetworks = useAvailableNetworks();

  const validationSchema = rawNetworkFormSchema
    .transform(sanitizeNetwork)
    .pipe(getNetworkValidationScheme(availableNetworks, network));

  const form = useAppForm({
    defaultValues: {
      name: network?.name ?? "",
      rpcUrl: network?.rpcUrl ?? "",
      tzktApiUrl: network?.tzktApiUrl ?? "",
      tzktExplorerUrl: network?.tzktExplorerUrl ?? "",
      buyTezUrl: network?.buyTezUrl ?? "",
    } as NetworkFormValues,
    validators: {
      onMount: validationSchema,
      onChange: validationSchema,
    },
    onSubmitMeta: { saveAnyway: false },
    onSubmit: async ({ value, meta }) => {
      const sanitized = sanitizeNetwork(value);
      await saveNetwork(
        {
          ...(network?.kind === "tezos-l1" ? { kind: network.kind } : {}),
          ...sanitized,
          name: network?.name ?? sanitized.name,
        },
        meta
      );
    },
  });

  return (
    <form.AppForm>
      <ModalContent>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <ModalHeader textAlign="center">
            {mode === "edit" ? "Edit" : "Add"} Network
            <ModalCloseButton />
          </ModalHeader>
          <ModalBody>
            {mode === "create" && (
              <form.AppField name="name">
                {() => (
                  <FormFieldControl marginTop="32px" marginBottom="24px">
                    <FormLabel>Name</FormLabel>
                    <FormTextInput placeholder="mainnet" />
                    <FieldErrorMessage />
                  </FormFieldControl>
                )}
              </form.AppField>
            )}
            <form.AppField name="rpcUrl">
              {() => (
                <FormFieldControl marginBottom="24px">
                  <FormLabel>RPC URL</FormLabel>
                  <FormTextInput placeholder="https://prod.tcinfra.net/rpc/mainnet" />
                  <FieldErrorMessage />
                </FormFieldControl>
              )}
            </form.AppField>
            <form.AppField name="tzktApiUrl">
              {() => (
                <FormFieldControl marginBottom="24px">
                  <FormLabel>Tzkt API URL</FormLabel>
                  <FormTextInput placeholder="https://api.shadownet.tzkt.io" />
                  <FieldErrorMessage />
                </FormFieldControl>
              )}
            </form.AppField>
            <form.AppField name="tzktExplorerUrl">
              {() => (
                <FormFieldControl marginBottom="24px">
                  <FormLabel>Tzkt Explorer URL</FormLabel>
                  <FormTextInput placeholder="https://shadownet.tzkt.io" />
                  <FieldErrorMessage />
                </FormFieldControl>
              )}
            </form.AppField>
            <form.AppField name="buyTezUrl">
              {() => (
                <FormFieldControl>
                  <FormLabel>Buy tez URL</FormLabel>
                  <FormTextInput placeholder="https://faucet.shadownet.teztnets.com" />
                  <FieldErrorMessage />
                </FormFieldControl>
              )}
            </form.AppField>
            <NetworkSaveNotice
              marginTop="24px"
              onSaveAnyway={() => void form.handleSubmit({ saveAnyway: true })}
              problem={problem}
            />
            <ModalFooter>
              <FormSubmitButton width="100%">
                {mode === "edit" ? "Save changes" : "Add network"}
              </FormSubmitButton>
            </ModalFooter>
          </ModalBody>
        </form>
      </ModalContent>
    </form.AppForm>
  );
};
