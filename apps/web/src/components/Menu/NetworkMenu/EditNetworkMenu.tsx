import { FormLabel, Input, VStack } from "@maroni/components/ui";
import {
  NetworkSaveNotice,
  getNetworkValidationScheme,
  useAppForm,
  useDynamicDrawerContext,
  useSaveNetwork,
} from "@maroni/components";
import { useAvailableNetworks } from "@maroni/state";
import { type Network } from "@maroni/tezos";

import { FormFieldControl } from "../../form/FormFieldControl";
import { DrawerContentWrapper } from "../DrawerContentWrapper";

type EditNetworkMenuProps = {
  network?: Network;
};

type NetworkFormValues = {
  name: string;
  rpcUrl: string;
  tzktApiUrl: string;
  tzktExplorerUrl: string;
  buyTezUrl: string;
};

const removeTrailingSlashes = (url: string) => url.replace(/\/+$/g, "");

const normalizeNetworkValues = (values: NetworkFormValues): NetworkFormValues => ({
  ...values,
  rpcUrl: removeTrailingSlashes(values.rpcUrl),
  tzktApiUrl: removeTrailingSlashes(values.tzktApiUrl),
  tzktExplorerUrl: removeTrailingSlashes(values.tzktExplorerUrl),
});

export const EditNetworkMenu = ({ network }: EditNetworkMenuProps) => {
  const { goBack } = useDynamicDrawerContext();
  const { saveNetwork, problem } = useSaveNetwork(network, goBack);
  const availableNetworks = useAvailableNetworks();
  const schema = getNetworkValidationScheme(availableNetworks, network);

  const validateNetwork = ({ value }: { value: NetworkFormValues }) => {
    const result = schema.safeParse(normalizeNetworkValues(value));
    if (result.success) {
      return undefined;
    }

    const fields: Partial<Record<keyof NetworkFormValues, string>> = {};
    for (const issue of result.error.issues) {
      const key = issue.path[0];
      if (
        typeof key === "string" &&
        key in value &&
        fields[key as keyof NetworkFormValues] === undefined
      ) {
        fields[key as keyof NetworkFormValues] = issue.message;
      }
    }
    return { fields };
  };

  const form = useAppForm({
    defaultValues: {
      name: network?.name ?? "",
      rpcUrl: network?.rpcUrl ?? "",
      tzktApiUrl: network?.tzktApiUrl ?? "",
      tzktExplorerUrl: network?.tzktExplorerUrl ?? "",
      buyTezUrl: network?.buyTezUrl ?? "",
    },
    validators: {
      onMount: validateNetwork,
      onChange: validateNetwork,
    },
    onSubmitMeta: { saveAnyway: false },
    onSubmit: async ({ value, meta }) => {
      const normalized = normalizeNetworkValues(value);
      await saveNetwork(
        {
          ...(network?.kind === "tezos-l1" ? { kind: network.kind } : {}),
          name: network?.name ?? normalized.name,
          rpcUrl: normalized.rpcUrl,
          tzktApiUrl: normalized.tzktApiUrl,
          tzktExplorerUrl: normalized.tzktExplorerUrl,
          buyTezUrl: normalized.buyTezUrl,
        },
        meta
      );
    },
  });

  return (
    <DrawerContentWrapper title={`${network ? "Edit" : "Add"} network`}>
      <form.AppForm>
        <form
          onSubmit={event => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <VStack gap="30px" marginTop="40px" spacing="0">
            {!network && (
              <FormFieldControl name="name">
                <FormLabel>Name</FormLabel>
                <form.Field name="name">
                  {field => (
                    <Input
                      name={field.name}
                      onBlur={field.handleBlur}
                      onChange={event => field.handleChange(event.target.value)}
                      placeholder="mainnet"
                      value={field.state.value}
                    />
                  )}
                </form.Field>
              </FormFieldControl>
            )}
            <FormFieldControl name="rpcUrl">
              <FormLabel>RPC URL</FormLabel>
              <form.Field name="rpcUrl">
                {field => (
                  <Input
                    name={field.name}
                    onBlur={field.handleBlur}
                    onChange={event => field.handleChange(event.target.value)}
                    placeholder="https://prod.tcinfra.net/rpc/mainnet"
                    value={field.state.value}
                  />
                )}
              </form.Field>
            </FormFieldControl>
            <FormFieldControl name="tzktApiUrl">
              <FormLabel>Tzkt API URL</FormLabel>
              <form.Field name="tzktApiUrl">
                {field => (
                  <Input
                    name={field.name}
                    onBlur={field.handleBlur}
                    onChange={event => field.handleChange(event.target.value)}
                    placeholder="https://api.ghostnet.tzkt.io"
                    value={field.state.value}
                  />
                )}
              </form.Field>
            </FormFieldControl>
            <FormFieldControl name="tzktExplorerUrl">
              <FormLabel>Tzkt Explorer URL</FormLabel>
              <form.Field name="tzktExplorerUrl">
                {field => (
                  <Input
                    name={field.name}
                    onBlur={field.handleBlur}
                    onChange={event => field.handleChange(event.target.value)}
                    placeholder="https://ghostnet.tzkt.io"
                    value={field.state.value}
                  />
                )}
              </form.Field>
            </FormFieldControl>

            <FormFieldControl name="buyTezUrl">
              <FormLabel>Buy tez URL</FormLabel>
              <form.Field name="buyTezUrl">
                {field => (
                  <Input
                    name={field.name}
                    onBlur={field.handleBlur}
                    onChange={event => field.handleChange(event.target.value)}
                    placeholder="https://faucet.ghostnet.teztnets.com"
                    value={field.state.value}
                  />
                )}
              </form.Field>
            </FormFieldControl>
            <NetworkSaveNotice
              onSaveAnyway={() => void form.handleSubmit({ saveAnyway: true })}
              problem={problem}
            />
          </VStack>
          <form.FormSubmitButton width="100%" marginTop="30px" variant="primary">
            {network ? "Save changes" : "Add network"}
          </form.FormSubmitButton>
        </form>
      </form.AppForm>
    </DrawerContentWrapper>
  );
};
