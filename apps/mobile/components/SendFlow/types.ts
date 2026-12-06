import { type EstimatedAccountOperations } from "@maroni/core";

export interface SignDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  operations: EstimatedAccountOperations;
  mode: "single" | "batch";
  data?: unknown;
}
