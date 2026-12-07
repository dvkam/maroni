import { useDisclosure } from "@maroni/components/ui";
import { type PropsWithChildren, createContext, useContext, useMemo, useState } from "react";
import { type SigningType } from "@ecadlabs/beacon-types";

interface SignPayloadModalContextState {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  isLoading: boolean;
  setIsLoading: (isLoading: boolean) => void;
  signingType: SigningType | null;
  setSigningType: (signingType: SigningType) => void;
  payload: string | null;
  setPayload: (payload: string) => void;
}

const SignPayloadModalContext = createContext<SignPayloadModalContextState | undefined>(undefined);

export const SignPayloadModalProvider = ({ children }: PropsWithChildren) => {
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [isLoading, setIsLoading] = useState(false);
  const [signingType, setSigningType] = useState<SigningType | null>(null);
  const [payload, setPayload] = useState<string | null>(null);
  const contextValue = useMemo(
    () => ({
      isOpen,
      onOpen,
      onClose,
      isLoading,
      setIsLoading,
      signingType,
      setSigningType,
      payload,
      setPayload,
    }),
    [isOpen, onOpen, onClose, isLoading, signingType, payload]
  );

  return <SignPayloadModalContext value={contextValue}>{children}</SignPayloadModalContext>;
};

export const useSignPayloadModalContext = (): SignPayloadModalContextState => {
  const context = useContext(SignPayloadModalContext);
  if (context === undefined) {
    throw new Error("useSignPayloadModalContext must be used within a SignPayloadModalProvider");
  }
  return context;
};
