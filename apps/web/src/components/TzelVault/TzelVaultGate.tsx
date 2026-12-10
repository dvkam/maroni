import { Box, Spinner } from "@maroni/components/ui";
import { useIsTzelActive } from "@maroni/state";
import { Suspense, lazy } from "react";

const LazyTzelWatchView = lazy(() => import("./TzelVaultLazy"));

export const TzelVaultGate = () => {
  const isTzelActive = useIsTzelActive();
  if (!isTzelActive) {
    return null;
  }

  return (
    <Box marginTop="16px">
      <Suspense fallback=<Spinner />>
        <LazyTzelWatchView />
      </Suspense>
    </Box>
  );
};
