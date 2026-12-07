import { useDisclosure } from "@maroni/components/ui";
import { type EstimatedAccountOperations } from "@maroni/core";
import { type PropsWithChildren, createContext, useContext, useMemo, useState } from "react";

interface OperationModalContextState {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  isLoading: boolean;
  setIsLoading: (isLoading: boolean) => void;
  estimatedOperations: EstimatedAccountOperations | null;
  setEstimatedOperations: (estimatedOperations: EstimatedAccountOperations | null) => void;
}

const OperationModalContext = createContext<OperationModalContextState | undefined>(undefined);

export const OperationModalProvider = ({ children }: PropsWithChildren) => {
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [isLoading, setIsLoading] = useState(false);
  const [estimatedOperations, setEstimatedOperations] = useState<EstimatedAccountOperations | null>(
    null
  );
  const contextValue = useMemo(
    () => ({
      isOpen,
      onOpen,
      onClose,
      isLoading,
      setIsLoading,
      estimatedOperations,
      setEstimatedOperations,
    }),
    [isOpen, onOpen, onClose, isLoading, estimatedOperations]
  );

  return <OperationModalContext value={contextValue}>{children}</OperationModalContext>;
};

export const useOperationModalContext = (): OperationModalContextState => {
  const context = useContext(OperationModalContext);
  if (context === undefined) {
    throw new Error("useOperationModalContext must be used within a OperationModalProvider");
  }
  return context;
};
