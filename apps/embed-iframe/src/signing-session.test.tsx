import { type SigningType } from "@ecadlabs/beacon-types";
import { type ResponseMessage, type UserData } from "@maroni/embed";
import { fireEvent, render } from "@testing-library/react";
import { type PropsWithChildren, useState } from "react";

import { EmbeddedComponent } from "./EmbeddedComponent";

const origin = "https://signing-client.example";
const unauthorizedOrigin = "https://untrusted-client.example";
const mocks = vi.hoisted(() => ({
  getUserData: vi.fn<() => UserData | null>(),
  openSignPayloadModal: vi.fn<(signingType: SigningType, payload: string) => void>(),
  sendResponse: vi.fn<(response: ResponseMessage, explicitOrigin?: string) => void>(),
  setColorMode: vi.fn<(mode: string) => void>(),
  setNetwork: vi.fn(),
  setDAppOrigin: vi.fn(),
}));

vi.mock("@maroni/components/ui", () => ({
  Box: ({ children }: PropsWithChildren) => <div>{children}</div>,
  useColorMode: () => ({ setColorMode: mocks.setColorMode }),
}));
vi.mock("./ClientsPermissions", () => ({
  getPermissionsForOrigin: (candidate: string) =>
    candidate === origin ? { signPayload: true } : null,
}));
vi.mock("./loginModalHooks", () => ({ useLoginModal: () => ({}) }));
vi.mock("./operationModalHooks", () => ({ useOperationModal: () => ({}) }));
vi.mock("./signPayloadModalHooks", () => ({
  useSignPayloadModal: () => {
    const [open, setOpen] = useState(false);
    return {
      modalElement: open ? <div>Sign Payload</div> : null,
      onOpen: (signingType: SigningType, payload: string) => {
        mocks.openSignPayloadModal(signingType, payload);
        setOpen(true);
      },
    };
  },
}));
vi.mock("./utils", () => ({ sendResponse: mocks.sendResponse }));
vi.mock("./EmbedAppContext", () => {
  const embedApp = {
    getNetwork: () => "mainnet",
    getUserData: mocks.getUserData,
    setNetwork: mocks.setNetwork,
    setDAppOrigin: mocks.setDAppOrigin,
  };
  return { useEmbedApp: () => embedApp };
});
vi.mock("./env", () => ({ ENVIRONMENT: "mainnet" }));

const requestSignature = () => {
  const view = render(<EmbeddedComponent />);
  fireEvent(
    window,
    new MessageEvent("message", {
      origin,
      data: JSON.stringify({ type: "sign_request", signingType: "raw", payload: "0501" }),
    })
  );
  return view;
};

test("rejects a signed-out mainnet signature request before opening approval", () => {
  mocks.getUserData.mockReturnValue(null);
  const view = requestSignature();
  expect(view.queryByText("Sign Payload")).toBeNull();
  expect(mocks.openSignPayloadModal).not.toHaveBeenCalled();
  expect(mocks.sendResponse).toHaveBeenLastCalledWith(
    expect.objectContaining({ type: "sign_response", error: "no_login_data" }),
    origin
  );
});

test("sends init_complete without userData and opens signature approval without another handshake", () => {
  const userData: UserData = { pk: "pk", pkh: "pkh", id: "user", typeOfLogin: "google" };
  mocks.getUserData.mockReturnValue(userData);
  const view = requestSignature();
  expect(view.getByText("Sign Payload")).toBeDefined();
  expect(mocks.openSignPayloadModal).toHaveBeenCalledWith("raw", "0501");
  expect(mocks.sendResponse).toHaveBeenCalledExactlyOnceWith({ type: "init_complete" });
});

test("returns stored userData only on config_response to an authorized origin and never to unauthorized origins", () => {
  const userData: UserData = { pk: "pk", pkh: "pkh", id: "user", typeOfLogin: "google" };
  mocks.getUserData.mockReturnValue(userData);
  render(<EmbeddedComponent />);

  // Initial mount readiness leaks zero user data.
  expect(mocks.sendResponse).toHaveBeenCalledExactlyOnceWith({ type: "init_complete" });

  // Unauthorized mainnet origin gets no_permissions and zero userData even when requesting ghostnet.
  for (const network of ["mainnet", "ghostnet"] as const) {
    fireEvent(
      window,
      new MessageEvent("message", {
        origin: unauthorizedOrigin,
        data: JSON.stringify({ type: "config_request", config: { network } }),
      })
    );
    expect(mocks.sendResponse).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: "config_response", error: "no_permissions" }),
      unauthorizedOrigin
    );
  }
  expect(mocks.setDAppOrigin).not.toHaveBeenCalled();

  // Authorized mainnet origin receives userData pinned to its exact origin.
  fireEvent(
    window,
    new MessageEvent("message", {
      origin,
      data: JSON.stringify({ type: "config_request", config: { network: "mainnet" } }),
    })
  );
  expect(mocks.setDAppOrigin).toHaveBeenCalledWith(origin);
  expect(mocks.sendResponse).toHaveBeenLastCalledWith(
    { type: "config_response", userData },
    origin
  );
});
