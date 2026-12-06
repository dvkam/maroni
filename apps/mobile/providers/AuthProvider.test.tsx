import { render, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";

import { AuthProvider, useAuthContext } from "./AuthProvider";

const { mockWeb3Auth, mockRedirect } = vi.hoisted(() => ({
  mockWeb3Auth: {
    connected: false,
    init: vi.fn().mockResolvedValue(undefined),
  },
  mockRedirect: vi.fn(),
}));

vi.mock("../services/auth/AuthClient", () => ({
  web3auth: mockWeb3Auth,
}));

vi.mock("../services/auth/useRedirectToAuthorized", () => ({
  useRedirectToAuthorized: mockRedirect,
}));

const ContextConsumer = () => {
  const { web3auth } = useAuthContext();
  return <Text testID="status">{web3auth.connected ? "connected" : "disconnected"}</Text>;
};

describe("AuthProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockWeb3Auth.connected = false;
    mockWeb3Auth.init.mockResolvedValue(undefined);
  });

  it("throws when useAuthContext is used outside AuthProvider", async () => {
    await expect(render(<ContextConsumer />)).rejects.toThrow(
      "useAuthContext must be used within an AuthProvider"
    );
  });

  it("initializes web3auth when disconnected and invokes useRedirectToAuthorized", async () => {
    const { getByTestId } = await render(
      <AuthProvider>
        <ContextConsumer />
      </AuthProvider>
    );

    expect(getByTestId("status").props["children"]).toBe("disconnected");
    expect(mockRedirect).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(mockWeb3Auth.init).toHaveBeenCalledTimes(1);
    });
  });

  it("skips web3auth.init when already connected", async () => {
    mockWeb3Auth.connected = true;

    const { getByTestId } = await render(
      <AuthProvider>
        <ContextConsumer />
      </AuthProvider>
    );

    expect(getByTestId("status").props["children"]).toBe("connected");
    expect(mockWeb3Auth.init).not.toHaveBeenCalled();
  });

  it("logs an error if web3auth.init rejects", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mockWeb3Auth.init.mockRejectedValueOnce(new Error("init failed"));

    await render(
      <AuthProvider>
        <ContextConsumer />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(errorSpy).toHaveBeenCalledWith("Error initializing web3auth", expect.any(Error));
    });
    errorSpy.mockRestore();
  });
});
