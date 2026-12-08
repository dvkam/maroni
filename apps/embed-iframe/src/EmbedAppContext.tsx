import {
  type PropsWithChildren,
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
} from "react";

import { type Network, type TypeOfLogin, type UserData, isUserData } from "@maroni/embed";

import { setResponseTargetOrigin } from "./utils";

const USER_DATA_KEY = "maroni-embed-user-data";

const loadStoredUserData = (): UserData | null => {
  const raw = localStorage.getItem(USER_DATA_KEY);
  if (raw === null || raw === "") {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return isUserData(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

interface EmbedAppContextState {
  getUserData: () => UserData | null;
  getNetwork: () => Network | null;
  getLoginOptions: () => TypeOfLogin[];
  setUserData: (userData: UserData | null) => void;
  setNetwork: (network: Network) => void;
  setLoginOptions: (loginOptions: TypeOfLogin[]) => void;
  getDAppOrigin: () => string;
  setDAppOrigin: (origin: string) => void;
}

const EmbedAppContext = createContext<EmbedAppContextState | undefined>(undefined);

export const EmbedAppProvider = ({ children }: PropsWithChildren) => {
  const userDataRef = useRef<UserData | null>(loadStoredUserData());
  const networkRef = useRef<Network | null>(null);

  const loginOptionsRef = useRef<TypeOfLogin[]>(["google", "reddit", "twitter", "facebook"]);

  const dAppOrigin = useRef<string>("");

  const getUserData = useCallback(() => userDataRef.current, []);
  const getNetwork = useCallback(() => networkRef.current, []);
  const getLoginOptions = useCallback(() => loginOptionsRef.current, []);
  const getDAppOrigin = useCallback(() => dAppOrigin.current, []);

  const setUserData = useCallback((userData: UserData | null) => {
    if (userData !== null) {
      localStorage.setItem(USER_DATA_KEY, JSON.stringify(userData));
    } else {
      localStorage.removeItem(USER_DATA_KEY);
    }
    userDataRef.current = userData;
  }, []);

  const setNetwork = useCallback((network: Network) => {
    networkRef.current = network;
  }, []);
  const setLoginOptions = useCallback((loginOptions: TypeOfLogin[]) => {
    loginOptionsRef.current = loginOptions;
  }, []);
  const setDAppOrigin = useCallback((origin: string) => {
    dAppOrigin.current = origin;
    setResponseTargetOrigin(origin);
  }, []);

  const contextValue = useMemo(
    () => ({
      getUserData,
      getNetwork,
      getLoginOptions,
      setUserData,
      setNetwork,
      setLoginOptions,
      getDAppOrigin,
      setDAppOrigin,
    }),
    [
      getUserData,
      getNetwork,
      getLoginOptions,
      setUserData,
      setNetwork,
      setLoginOptions,
      getDAppOrigin,
      setDAppOrigin,
    ]
  );

  return <EmbedAppContext value={contextValue}>{children}</EmbedAppContext>;
};

export const useEmbedApp = (): EmbedAppContextState => {
  const context = useContext(EmbedAppContext);
  if (context === undefined) {
    throw new Error("useEmbedApp must be used within a EmbedAppProvider");
  }
  return context;
};
