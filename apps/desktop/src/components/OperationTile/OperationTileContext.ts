import { type Address } from "@maroni/tezos";
import { createContext } from "react";

export type OperationTileContextType =
  | { mode: "page" }
  | { mode: "drawer"; selectedAddress: Address };

export const OperationTileContext = createContext<OperationTileContextType>({
  mode: "page",
});
