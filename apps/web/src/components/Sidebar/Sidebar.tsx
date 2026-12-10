import { Box } from "@maroni/components/ui";

import { AccountCard } from "../AccountCard";
import { TzelVaultGate } from "../TzelVault/TzelVaultGate";

export const Sidebar = () => (
  <Box>
    <AccountCard />
    <TzelVaultGate />
  </Box>
);
