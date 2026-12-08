import { Box, useColorMode } from "@maroni/components/ui";
import {
  type MaroniIframeConfig,
  type Network,
  type RequestMessage,
  type RequestType,
  parseRequestMessage,
  toMatchingResponseType,
} from "@maroni/embed";
import { useCallback, useEffect, useEffectEvent } from "react";

import { getPermissionsForOrigin } from "./ClientsPermissions";
import { useLoginModal } from "./loginModalHooks";
import { useOperationModal } from "./operationModalHooks";
import { sendResponse } from "./utils";
import { useEmbedApp } from "./EmbedAppContext";
import { useSignPayloadModal } from "./signPayloadModalHooks";
import { ENVIRONMENT } from "./env";

const checkNetworkEnvironment = (network: Network, requestType: RequestType, origin: string) => {
  if (network === "mainnet" && ENVIRONMENT !== "mainnet") {
    sendResponse(
      {
        type: toMatchingResponseType(requestType),
        error: "invalid_network",
        errorMessage: "Mainnet is not supported in this environment",
      },
      origin
    );
    return false;
  }
  return true;
};

export function EmbeddedComponent() {
  const { getNetwork, getUserData, setNetwork, setUserData, setLoginOptions, setDAppOrigin } =
    useEmbedApp();
  const { setColorMode } = useColorMode();

  const { onOpen: openLoginModal, modalElement: loginModalElement } = useLoginModal();
  const { onOpen: openOperationModal, modalElement: operationModalElement } = useOperationModal();
  const { onOpen: openSignPayloadModal, modalElement: signPayloadModalElement } =
    useSignPayloadModal();

  const applyConfig = useCallback(
    (config: MaroniIframeConfig, origin: string): boolean => {
      setNetwork(config.network);
      if (config.loginOptions) {
        if (config.loginOptions.length === 0) {
          sendResponse(
            {
              type: "config_response",
              error: "empty_login_options",
              errorMessage: "Login options must include at least one login type value.",
            },
            origin
          );
          return false;
        }
        setLoginOptions(config.loginOptions);
        if (getUserData() !== null && !config.loginOptions.includes(getUserData()!.typeOfLogin)) {
          setUserData(null);
        }
      }
      setColorMode(config.theme ?? "light");
      return true;
    },
    [getUserData, setColorMode, setLoginOptions, setNetwork, setUserData]
  );

  const validateClientPermissions = useCallback(
    (origin: string, request: RequestMessage): boolean => {
      if (request.type === "config_request") {
        if (!checkNetworkEnvironment(request.config.network, request.type, origin)) {
          return false;
        }
        if (request.config.network === "mainnet" && !getPermissionsForOrigin(origin)) {
          console.error(`No permissions for origin (${origin})`);
          sendResponse(
            {
              type: toMatchingResponseType(request.type),
              error: "no_permissions",
              errorMessage: "No permissions found for given origin",
            },
            origin
          );
          return false;
        }
        return true;
      }
      if (getNetwork() === null) {
        sendResponse(
          {
            type: toMatchingResponseType(request.type),
            error: "no_network_data",
            errorMessage: "Network data is not available. Try restarting the component.",
          },
          origin
        );
        return false;
      }
      // ghostnet checks
      if (getNetwork() === "ghostnet") {
        return true;
      }
      // mainnet checks
      if (!checkNetworkEnvironment(getNetwork()!, request.type, origin)) {
        return false;
      }
      const clientPermissions = getPermissionsForOrigin(origin);
      if (!clientPermissions) {
        console.error(`No permissions for origin (${origin})`);
        sendResponse(
          {
            type: toMatchingResponseType(request.type),
            error: "no_permissions",
            errorMessage: "No permissions found for given origin",
          },
          origin
        );
        return false;
      }
      switch (request.type) {
        case "login_request":
        case "logout_request":
          if (!clientPermissions.login) {
            sendResponse(
              {
                type: toMatchingResponseType(request.type),
                error: "no_permissions",
                errorMessage: "No permissions found for login actions",
              },
              origin
            );
            return false;
          }
          break;
        case "operation_request":
          if (!clientPermissions.operations) {
            sendResponse(
              {
                type: toMatchingResponseType(request.type),
                error: "no_permissions",
                errorMessage: "No permissions found for operation actions",
              },
              origin
            );
            return false;
          }
          break;
        case "sign_request":
          if (!clientPermissions.signPayload) {
            sendResponse(
              {
                type: toMatchingResponseType(request.type),
                error: "no_permissions",
                errorMessage: "No permissions found for sign actions",
              },
              origin
            );
            return false;
          }
      }
      return true;
    },
    [getNetwork]
  );

  const validateUserSession = useCallback(
    (requestType: RequestType, origin: string): boolean => {
      if (getUserData() === null) {
        sendResponse(
          {
            type: toMatchingResponseType(requestType),
            error: "no_login_data",
            errorMessage: "User's login data is not available. Please login first.",
          },
          origin
        );
        return false;
      } else if (getNetwork() === null) {
        sendResponse(
          {
            type: toMatchingResponseType(requestType),
            error: "no_network_data",
            errorMessage: "Network data is not available. Try restarting the component.",
          },
          origin
        );
        return false;
      }
      return true;
    },
    [getNetwork, getUserData]
  );

  const handleRequest = useEffectEvent((event: MessageEvent<unknown>) => {
    if (event.origin === "" || event.origin === "null") {
      return;
    }
    if (
      (window.parent !== window && event.source !== window.parent) ||
      (event.source !== null && event.source !== window.parent)
    ) {
      return;
    }

    const data = parseRequestMessage(event.data);
    if (data === null) {
      return;
    }

    if (!validateClientPermissions(event.origin, data)) {
      return;
    }
    setDAppOrigin(event.origin);

    switch (data.type) {
      case "config_request": {
        if (!applyConfig(data.config, event.origin)) {
          break;
        }
        const userData = getUserData();
        sendResponse(
          userData !== null ? { type: "config_response", userData } : { type: "config_response" },
          event.origin
        );
        break;
      }
      case "login_request":
        if (getUserData() !== null) {
          sendResponse(
            {
              type: "login_response",
              error: "user_already_logged_in",
              errorMessage: "UserData is already available",
            },
            event.origin
          );
        } else {
          openLoginModal();
        }
        break;
      case "logout_request":
        setUserData(null);
        sendResponse({ type: "logout_response" }, event.origin);
        break;
      case "operation_request":
        if (validateUserSession(data.type, event.origin)) {
          void openOperationModal(data.operations);
        }
        break;
      case "sign_request":
        if (validateUserSession(data.type, event.origin)) {
          openSignPayloadModal(data.signingType, data.payload);
        }
    }
  });

  useEffect(() => {
    const controller = new AbortController();
    const onMessage = (event: MessageEvent<unknown>) => handleRequest(event);
    window.addEventListener("message", onMessage, { signal: controller.signal });

    // Readiness ping carries no userData; userData is only returned after config_request verifies origin.
    sendResponse({ type: "init_complete" });

    return () => {
      controller.abort();
    };
  }, []);

  return (
    <Box className="embedded-component">
      {loginModalElement}
      {operationModalElement}
      {signPayloadModalElement}
    </Box>
  );
}
