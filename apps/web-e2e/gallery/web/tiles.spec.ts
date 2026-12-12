import { describeTileReach } from "../tiles";

describeTileReach("web", [
  {
    entry: "home/layout",
    tile: "account-tile",
    because:
      "the account card opens the account list on a press only; it holds buttons of its own, so it needs a button stretched over it, as the NFT tiles have",
  },
]);
