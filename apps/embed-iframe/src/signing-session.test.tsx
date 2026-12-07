import { type SigningType } from "@ecadlabs/beacon-types";
import { fireEvent, render } from "@testing-library/react";
import { type ResponseMessage, type UserData } from "@trilitech-umami/umami-embed";
import { type PropsWithChildren, useState } from "react";

import { EmbeddedComponent } from "./EmbeddedComponent";

const origin = "https://signing-client.example";
const mocks = vi.hoisted(() => ({
  getUserData: vi.fn<() => UserData | null>(),
  openSignPayloadModal: vi.fn<(signingType: SigningType, payload: string) => void>(),
  sendResponse: vi.fn<(response: ResponseMessage) => void>(),
}));

vi.mock("@maroni/components/ui", () => ({
  Box: ({ children }: PropsWithChildren) => <div>{children}</div>,
  useColorMode: () => ({}),
}));
vi.mock("@trilitech-umami/umami-embed", () => ({
  toMatchingResponseType: () => "sign_response",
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
    setDAppOrigin: () => undefined,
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
    expect.objectContaining({ type: "sign_response", error: "no_login_data" })
  );
});

test("opens signature approval without sending another iframe handshake", () => {
  const userData: UserData = { pk: "pk", pkh: "pkh", id: "user", typeOfLogin: "google" };
  mocks.getUserData.mockReturnValue(userData);
  const view = requestSignature();
  expect(view.getByText("Sign Payload")).toBeDefined();
  expect(mocks.openSignPayloadModal).toHaveBeenCalledWith("raw", "0501");
  expect(mocks.sendResponse).toHaveBeenCalledExactlyOnceWith({ type: "init_complete", userData });
});
