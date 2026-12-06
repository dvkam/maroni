import { type EstimatedAccountOperations } from "@umami/core";

export interface SignDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  operations: EstimatedAccountOperations;
  mode: "single" | "batch";
  data?: unknown;
}
