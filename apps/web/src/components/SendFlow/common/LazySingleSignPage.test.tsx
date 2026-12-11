import { mockImplicitAccount, mockTezOperation } from "@maroni/core";
import { makeStore, networksActions } from "@maroni/state";
import { executeParams } from "@maroni/test-utils";
import { GHOSTNET } from "@maroni/tezos";

import { LazySingleSignPage, reloadSingleSignPage } from "./LazySingleSignPage";
// Loaded with this file, so that the page's download fails or succeeds at once, however slow the
// machine: only the getter below decides which.
import "./RequestSignPage";
import { act, renderInModal, screen, userEvent } from "../../../testUtils";
import { type SdkSignPageProps } from "../utils";

// Lets a test make the download of the sign page fail, the way a failed chunk request does.
const download = vi.hoisted(() => ({ fails: false }));
vi.mock("./RequestSignPage", async importOriginal => {
  const actual = await importOriginal<{ SingleSignPage: unknown }>();
  return {
    get SingleSignPage() {
      if (download.fails) {
        throw new TypeError("Failed to fetch dynamically imported module");
      }
      return actual.SingleSignPage;
    },
  };
});

const signProps: SdkSignPageProps = {
  headerProps: {
    network: GHOSTNET,
    appName: "mockDappName",
    requestId: { sdkType: "beacon", id: "messageid" },
  },
  operation: {
    type: "implicit",
    sender: mockImplicitAccount(0),
    signer: mockImplicitAccount(0),
    operations: [mockTezOperation(0)],
    network: GHOSTNET,
    estimates: [executeParams({ fee: 123 })],
  },
};

afterEach(() => {
  download.fails = false;
});

describe("<LazySingleSignPage />", () => {
  it("downloads the page with its checks, and offers to try again when that fails", async () => {
    const user = userEvent.setup();
    const store = makeStore();
    store.dispatch(networksActions.setCurrent(GHOSTNET));
    reloadSingleSignPage();
    download.fails = true;
    await renderInModal(<LazySingleSignPage {...signProps} />, store);

    expect(await screen.findByText(/The signing view could not be loaded/)).toBeVisible();
    expect(screen.getByRole("heading", { name: "Operation request" })).toBeVisible();

    download.fails = false;
    await act(() => user.click(screen.getByRole("button", { name: "Try again" })));

    expect(await screen.findByTestId("tez")).toBeInTheDocument();
    expect(screen.getByTestId("what-changes")).toBeInTheDocument();
  });
});
