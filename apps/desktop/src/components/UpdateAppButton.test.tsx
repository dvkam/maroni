import { mockToast } from "@maroni/state";

import { UpdateAppButton } from "./UpdateAppButton";
import { act, render, screen, userEvent, waitFor } from "../mocks/testUtils";

const mockElectronAPI = (installAppUpdateAndQuit: () => Promise<void>) => {
  vi.stubGlobal("electronAPI", {
    onAppUpdateAnnounced: vi.fn(),
    // The update has been downloaded.
    onAppUpdateDownloaded: (callback: () => void) => callback(),
    installAppUpdateAndQuit,
  });
};

describe("<UpdateAppButton />", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("installs the downloaded update when clicked", async () => {
    const user = userEvent.setup();
    const install = vi.fn(() => new Promise<void>(() => {}));
    mockElectronAPI(install);
    render(<UpdateAppButton />);

    await act(() => user.click(screen.getByRole("button", { name: "Update Maroni" })));

    expect(install).toHaveBeenCalledTimes(1);
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("tells the user when the update cannot be installed", async () => {
    const user = userEvent.setup();
    mockElectronAPI(() => Promise.reject(new Error("Request refused")));
    render(<UpdateAppButton />);

    await act(() => user.click(screen.getByRole("button", { name: "Update Maroni" })));

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith({
        description: "Maroni couldn't install the update. Restart Maroni and try again.",
        status: "error",
      })
    );
  });
});
