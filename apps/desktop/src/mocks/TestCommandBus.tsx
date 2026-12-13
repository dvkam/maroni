import { useRouter } from "@tanstack/react-router";
import { type PropsWithChildren } from "react";

import { CommandBus } from "../commands/CommandBus";
import { type Vault, type VaultState } from "../vault/vault";

/** A vault whose state does not change: open, unless a test says otherwise. */
export const fixedVault = (
  state: VaultState = { status: "open" }
): Pick<Vault, "getState" | "subscribe"> => ({
  getState: () => state,
  subscribe: () => () => {},
});

/** The command bus as the app mounts it, over the test router of `render` (./testUtils.tsx). */
export const TestCommandBus = ({
  vault = fixedVault(),
  children,
}: PropsWithChildren<{ vault?: Pick<Vault, "getState" | "subscribe"> }>) => {
  const router = useRouter();
  return (
    <CommandBus router={router} vault={vault}>
      {children}
    </CommandBus>
  );
};
