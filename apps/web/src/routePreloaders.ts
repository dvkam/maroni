export const loadTokens = () => import("./views/Tokens").then(m => ({ default: m.Tokens }));
export const loadActivity = () => import("./views/Activity").then(m => ({ default: m.Activity }));
export const loadEarn = () => import("./views/Earn").then(m => ({ default: m.Earn }));
export const loadNFTs = () => import("./views/NFTs").then(m => ({ default: m.NFTs }));

export type WebTabRoute = "/tokens" | "/nfts" | "/earn" | "/activity";

export const preloadWebRoute = (to: WebTabRoute) => {
  switch (to) {
    case "/activity":
      void loadActivity().catch(() => undefined);
      break;
    case "/earn":
      void loadEarn().catch(() => undefined);
      break;
    case "/nfts":
      void loadNFTs().catch(() => undefined);
      break;
    case "/tokens":
      void loadTokens().catch(() => undefined);
      break;
  }
};
