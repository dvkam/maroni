import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";

import { openBrowser } from "./browserUtils";
import { getToken, saveToken } from "./tokenManager";

describe("mobile utils", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("tokenManager", () => {
    it("saves a token via SecureStore", async () => {
      await saveToken("auth_key", "secret_val");
      expect(SecureStore.setItemAsync).toHaveBeenCalledWith("auth_key", "secret_val");
    });

    it("logs and swallows errors when saving a token fails", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      vi.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error("store full"));

      await expect(saveToken("auth_key", "secret_val")).resolves.toBeUndefined();
      expect(errorSpy).toHaveBeenCalledWith("Error saving token:", expect.any(Error));
      errorSpy.mockRestore();
    });

    it("retrieves a token via SecureStore", async () => {
      vi.mocked(SecureStore.getItemAsync).mockResolvedValueOnce("stored_token");

      const result = await getToken("auth_key");
      expect(SecureStore.getItemAsync).toHaveBeenCalledWith("auth_key");
      expect(result).toBe("stored_token");
    });

    it("returns null and logs when retrieving a token fails", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      vi.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error("read failed"));

      const result = await getToken("auth_key");
      expect(result).toBeNull();
      expect(errorSpy).toHaveBeenCalledWith("Error retrieving token:", expect.any(Error));
      errorSpy.mockRestore();
    });
  });

  describe("browserUtils", () => {
    it("opens a URL via WebBrowser", async () => {
      await openBrowser("https://umamiwallet.com");
      expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith("https://umamiwallet.com");
    });

    it("logs and swallows errors when opening a URL fails", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      vi.mocked(WebBrowser.openBrowserAsync).mockRejectedValueOnce(new Error("browser blocked"));

      await expect(openBrowser("https://umamiwallet.com")).resolves.toBeUndefined();
      expect(errorSpy).toHaveBeenCalledWith("Error opening browser:", expect.any(Error));
      errorSpy.mockRestore();
    });
  });
});
