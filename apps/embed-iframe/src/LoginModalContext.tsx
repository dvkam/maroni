import { useDisclosure } from "@maroni/components/ui";
import { type PropsWithChildren, createContext, useContext, useState } from "react";

interface LoginModalContextState {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  isLoading: boolean;
  setIsLoading: (isLoading: boolean) => void;
}

const LoginModalContext = createContext<LoginModalContextState | undefined>(undefined);

export const LoginModalProvider = ({ children }: PropsWithChildren) => {
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [isLoading, setIsLoading] = useState(false);

  return (
    <LoginModalContext value={{ isOpen, onOpen, onClose, isLoading, setIsLoading }}>
      {children}
    </LoginModalContext>
  );
};

export const useLoginModalContext = (): LoginModalContextState => {
  const context = useContext(LoginModalContext);
  if (context === undefined) {
    throw new Error("useLoginModalContext must be used within a LoginModalProvider");
  }
  return context;
};
