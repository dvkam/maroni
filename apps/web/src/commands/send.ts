import { type CommandDefinition, type CommandMeta } from "@maroni/core";
import { isAddressValid } from "@maroni/tezos";
import { z } from "zod";

import {
  requireNoModal,
  requireUnlockedWallet,
  requireVerified,
  requireWalletDialogs,
} from "./guards";
import { type WebCommandHost } from "./host";

const input = z
  .object({
    recipient: z.string().max(64).refine(isAddressValid, "Not a Tezos address.").optional(),
    // As a person types it in the form: tez, with at most six decimals.
    amount: z
      .string()
      .regex(/^\d{1,15}(\.\d{1,6})?$/, "An amount of tez, such as 12.5.")
      .optional(),
  })
  .strict()
  .optional();

const output = z.object({ modal: z.literal("send") });

/**
 * Opens the form the Send button of the account card opens, with the recipient and amount filled
 * in. The form is not submitted: the person checks it, continues to the sign page and signs
 * there with their password.
 */
export const sendCommand = (
  meta: CommandMeta,
  host: WebCommandHost
): CommandDefinition<z.infer<typeof input>, z.infer<typeof output>> => ({
  ...meta,
  input,
  output,
  handler: async values => {
    const account = requireUnlockedWallet(host);
    requireVerified(account);
    requireNoModal(host);
    await requireWalletDialogs(host).openSend(account, {
      recipient: values?.recipient ?? "",
      prettyAmount: values?.amount ?? "",
    });
    return { modal: "send" as const };
  },
});
