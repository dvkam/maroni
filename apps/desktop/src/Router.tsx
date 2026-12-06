/* istanbul ignore file */
import { RouterProvider } from "@tanstack/react-router";

import { router } from "./routerConfig";
import { useDeeplinkHandler } from "./utils/useDeeplinkHandler";

export const Router = () => {
  useDeeplinkHandler();

  return <RouterProvider router={router} />;
};
