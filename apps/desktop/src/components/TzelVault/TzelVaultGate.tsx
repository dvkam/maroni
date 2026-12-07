import { Box, Spinner } from "@maroni/components/ui";
import { useIsTzelActive } from "@maroni/state";
import { Suspense, lazy } from "react";

const LazyTzelWallet = lazy(() => import("./TzelVaultLazy"));

export const TzelVaultGate = () => {
  const isTzelActive = useIsTzelActive();
  if (!isTzelActive) {
    return null;
  }

  return (
    <Box marginTop="12px">
      <Suspense fallback=<Spinner />>
        <LazyTzelWallet />
      </Suspense>
    </Box>
  );
};
