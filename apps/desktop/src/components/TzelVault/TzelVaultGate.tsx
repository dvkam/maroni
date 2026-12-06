import { Box, Spinner } from "@maroni/components/ui";
import { useIsTzelActive, useLabsSettings, useSelectedNetwork } from "@maroni/state";
import { Suspense, lazy } from "react";

const LazyTzelVaultCard = lazy(() => import("./TzelVaultLazy"));

export const TzelVaultGate = () => {
  const isTzelActive = useIsTzelActive();
  const { tzelProverUrl, tzelDetectionUrl } = useLabsSettings();
  const network = useSelectedNetwork();

  if (!isTzelActive) {
    return null;
  }

  return (
    <Box marginTop="12px">
      <Suspense fallback=<Spinner />>
        <LazyTzelVaultCard
          detectionServiceUrl={tzelDetectionUrl}
          networkName={network.name}
          proverUrl={tzelProverUrl}
        />
      </Suspense>
    </Box>
  );
};
