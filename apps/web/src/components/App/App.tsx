import { Center, Spinner } from "@maroni/components/ui";
import { useHandleSession } from "@maroni/state";
import { Suspense, lazy } from "react";

import { SessionLogin } from "../../views/SessionLogin/SessionLogin";
import { Welcome } from "../../views/Welcome";

const AuthenticatedApp = lazy(() =>
  import("./AuthenticatedApp").then(m => ({ default: m.AuthenticatedApp }))
);

export const App = () => {
  const { isSessionActive, isOnboarded } = useHandleSession();

  if (!isSessionActive) {
    if (isOnboarded()) {
      return <SessionLogin />;
    }
    return <Welcome />;
  } else {
    return (
      <Suspense
        fallback={
          <Center minHeight="var(--maroni-viewport-height)">
            <Spinner />
          </Center>
        }
      >
        <AuthenticatedApp />
      </Suspense>
    );
  }
};
