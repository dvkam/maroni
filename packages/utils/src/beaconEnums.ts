// Runtime Beacon enums come from @ecadlabs/beacon-types, which is only a few kilobytes. Importing the
// same values from @ecadlabs/beacon-wallet makes the importing chunk depend on the whole Beacon and
// WalletConnect client, which the web app only loads when it starts Beacon.
export {
  BeaconErrorType,
  BeaconMessageType,
  SigningType,
  TezosOperationType,
} from "@ecadlabs/beacon-types";
