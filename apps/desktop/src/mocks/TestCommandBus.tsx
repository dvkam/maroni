import { useRouter } from "@tanstack/react-router";
import { type PropsWithChildren } from "react";

import { CommandBus } from "../commands/CommandBus";
import { type Vault, type VaultState } from "../vault/vault";

/** What the command bus needs of the vault. */
export type CommandBusVault = Pick<Vault, "getState" | "subscribe" | "lock">;

/** A vault whose state does not change: open, unless a test says otherwise. Locks nothing. */
export const fixedVault = (state: VaultState = { status: "open" }): CommandBusVault => ({
  getState: () => state,
  subscribe: () => () => {},
  lock: () => Promise.resolve(),
});

/** The command bus as the app mounts it, over the test router of `render` (./testUtils.tsx). */
export const TestCommandBus = ({
  vault = fixedVault(),
  children,
}: PropsWithChildren<{ vault?: CommandBusVault }>) => {
  const router = useRouter();
  return (
    <CommandBus router={router} vault={vault}>
      {children}
    </CommandBus>
  );
};
