import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

type MetroResolverContext = {
  resolveRequest: (
    context: MetroResolverContext,
    moduleName: string,
    platform: string | null
  ) => unknown;
};

type MetroConfig = {
  watchFolders: string[];
  resolver: {
    disableHierarchicalLookup?: boolean;
    unstable_enableSymlinks?: boolean;
    unstable_applyBrowserSpecAfterExports?: boolean;
    sourceExts: string[];
    resolverMainFields: string[];
    nodeModulesPaths: string[];
    extraNodeModules: Record<string, string>;
    resolveRequest: (
      context: MetroResolverContext,
      moduleName: string,
      platform: string | null
    ) => { filePath: string; type: string };
  };
};

describe("apps/mobile/metro.config.js", () => {
  const metroConfig = require("./metro.config.js") as MetroConfig;

  it("enables package-exports-first browser spec resolution and hierarchical node_modules lookup", () => {
    expect(metroConfig.resolver.unstable_applyBrowserSpecAfterExports).toBe(true);
    expect(metroConfig.resolver.disableHierarchicalLookup).not.toBe(true);
    expect(metroConfig.resolver.unstable_enableSymlinks).toBe(true);
  });

  it("preserves monorepo watchFolders, source extensions, and node polyfills", () => {
    expect(metroConfig.watchFolders).toHaveLength(1);
    expect(metroConfig.resolver.sourceExts).toEqual(expect.arrayContaining(["cjs", "mjs"]));
    expect(metroConfig.resolver.resolverMainFields).toEqual(["react-native", "browser", "main"]);
    expect(metroConfig.resolver.extraNodeModules).toEqual(
      expect.objectContaining({
        crypto: expect.any(String),
        buffer: expect.any(String),
        stream: expect.any(String),
      })
    );
  });

  it("redirects @maroni/crypto and redux-persist-transform-encrypt and delegates other modules", () => {
    const delegate = vi.fn(() => ({ filePath: "/resolved/other.js", type: "sourceFile" }));
    const context: MetroResolverContext = { resolveRequest: delegate };

    const cryptoRes = metroConfig.resolver.resolveRequest(context, "@maroni/crypto", "ios");
    expect(cryptoRes.type).toBe("sourceFile");
    expect(cryptoRes.filePath).toContain("crypto");

    const encryptRes = metroConfig.resolver.resolveRequest(
      context,
      "redux-persist-transform-encrypt",
      "android"
    );
    expect(encryptRes.type).toBe("sourceFile");
    expect(encryptRes.filePath).toContain("redux-persist-transform-encrypt");

    const otherRes = metroConfig.resolver.resolveRequest(context, "expo-router", "ios");
    expect(delegate).toHaveBeenCalledWith(context, "expo-router", "ios");
    expect(otherRes).toEqual({ filePath: "/resolved/other.js", type: "sourceFile" });
  });
});
