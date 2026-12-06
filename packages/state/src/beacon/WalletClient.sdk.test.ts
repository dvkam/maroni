import { WalletClient as SdkWalletClient } from "@ecadlabs/beacon-wallet";

import type * as WalletClientModule from "./WalletClient";

describe("WalletClient SDK destroy-then-reconnect integration", () => {
  it("recreates an undestroyed Beacon SDK WalletClient after destroy() so connect() starts transport", async () => {
    vi.resetModules();
    const { WalletClient } = await vi.importActual<typeof WalletClientModule>("./WalletClient");

    const seenInstances = new Set<SdkWalletClient>();
    const connectTransportSpy = vi
      .spyOn(
        SdkWalletClient.prototype as unknown as {
          connectTransport: (attempts: number, generation: symbol) => Promise<void>;
        },
        "connectTransport"
      )
      .mockImplementation(function (this: SdkWalletClient) {
        seenInstances.add(this);
        return Promise.resolve();
      });

    try {
      await WalletClient.init();
      await WalletClient.connect(vi.fn());
      expect(connectTransportSpy).toHaveBeenCalledTimes(1);
      expect(seenInstances.size).toBe(1);

      await WalletClient.destroy();

      await WalletClient.init();
      await WalletClient.connect(vi.fn());
      expect(connectTransportSpy).toHaveBeenCalledTimes(2);
      expect(seenInstances.size).toBe(2);

      await WalletClient.destroy();
    } finally {
      connectTransportSpy.mockRestore();
    }
  });
});
