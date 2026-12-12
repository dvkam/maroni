import { type KnownUnreachableTile, describeTileReach } from "../tiles";

// The account rows open the account's drawer on a press only, and hold buttons of their own.
const accountRows = (entry: string): KnownUnreachableTile => ({
  entry,
  tile: "account-tile-container",
  because: "an account row needs a button stretched over it, as the NFT tiles have",
});

// The settings cards open their drawer on a press only; their arrow is not a control either.
const settingsCards = [
  "Network Settings",
  "Error Logs",
  "Download backup file",
  "dApps",
  "Off-board Wallet",
  "Change Password",
].map((tile): KnownUnreachableTile => ({
  entry: "settings/view",
  tile,
  because: "a settings card needs to be a button of its own",
}));

describeTileReach("desktop", [
  accountRows("home/accounts"),
  accountRows("update/notice"),
  ...settingsCards,
  {
    entry: "onboarding/steps",
    tile: "select-input",
    because: "the derivation path picker is a list box of its own making, opened on a press only",
  },
]);
