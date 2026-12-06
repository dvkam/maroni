import { type OperationRequestOutput } from "@ecadlabs/beacon-wallet";
import { type EstimatedAccountOperations } from "@maroni/core";

export type BeaconSignPageProps = {
  operation: EstimatedAccountOperations;
  message: OperationRequestOutput;
};
