import { Box, Spinner } from "@maroni/components/ui";
import {
  readPersistedTzelEncryptedSeed,
  useIsTzelActive,
  useLabsSettings,
  useSelectedNetwork,
  useSetTzelEncryptedSeed,
} from "@maroni/state";
import { Suspense, lazy, useEffect } from "react";

const LazyTzelVaultCard = lazy(() => import("./TzelVaultLazy"));

export const TzelVaultGate = () => {
  const isTzelActive = useIsTzelActive();
  const { tzelProverUrl, tzelDetectionUrl, tzelEncryptedSeed } = useLabsSettings();
  const setTzelEncryptedSeed = useSetTzelEncryptedSeed();
  const network = useSelectedNetwork();

  useEffect(() => {
    if (tzelEncryptedSeed !== null) {
      return undefined;
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key !== "persist:root") {
        return;
      }
      const synced = readPersistedTzelEncryptedSeed();
      if (synced) {
        setTzelEncryptedSeed(synced);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [setTzelEncryptedSeed, tzelEncryptedSeed]);

  if (!isTzelActive) {
    return null;
  }

  return (
    <Box marginTop="12px">
      <Suspense fallback=<Spinner />>
        <LazyTzelVaultCard
          detectionServiceUrl={tzelDetectionUrl}
          encryptedSeed={tzelEncryptedSeed}
          networkName={network.name}
          onEncryptedSeedChange={setTzelEncryptedSeed}
          proverUrl={tzelProverUrl}
          readPersistedEncryptedSeed={readPersistedTzelEncryptedSeed}
        />
      </Suspense>
    </Box>
  );
};
