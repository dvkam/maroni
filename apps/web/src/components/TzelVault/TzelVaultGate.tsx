import { Box, Spinner } from "@maroni/components/ui";
import {
  useIsTzelActive,
  useLabsSettings,
  useSelectedNetwork,
  useSetTzelEncryptedSeed,
} from "@maroni/state";
import { Suspense, lazy } from "react";

const LazyTzelVaultCard = lazy(() => import("./TzelVaultLazy"));

export const TzelVaultGate = () => {
  const isTzelActive = useIsTzelActive();
  const { tzelProverUrl, tzelDetectionUrl, tzelEncryptedSeed } = useLabsSettings();
  const setTzelEncryptedSeed = useSetTzelEncryptedSeed();
  const network = useSelectedNetwork();

  if (!isTzelActive) {
    return null;
  }

  return (
    <Box marginTop="16px">
      <Suspense fallback=<Spinner />>
        <LazyTzelVaultCard
          detectionServiceUrl={tzelDetectionUrl}
          encryptedSeed={tzelEncryptedSeed}
          networkName={network.name}
          onEncryptedSeedChange={setTzelEncryptedSeed}
          proverUrl={tzelProverUrl}
        />
      </Suspense>
    </Box>
  );
};
